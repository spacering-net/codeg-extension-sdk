import { describe, expect, it, vi } from "vitest"

import {
  CodegError,
  defineExtension,
  ErrorCode,
  initializeParams,
  type Codeg,
  type InitializeParams,
  type PromptBeforeInput,
  type SlashCommandInput,
} from "../src/index.js"
import { createTestHost } from "../src/testing/index.js"

const PROMPT: PromptBeforeInput = {
  agent: "claude_code",
  kind: "prompt",
  origin: { kind: "user" },
  text: "fix PROJ-1",
}

/** An extension that keeps its `codeg` object for the test to drive. */
function keeper() {
  const box: { codeg?: Codeg } = {}
  const extension = defineExtension({
    activate(codeg) {
      box.codeg = codeg
    },
  })
  const codeg = (): Codeg => {
    if (box.codeg === undefined) throw new Error("not loaded")
    return box.codeg
  }
  return { extension, codeg }
}

describe("testing host", () => {
  it("load runs the handshake and returns the initialize result", async () => {
    const activate = vi.fn((codeg: Codeg) => {
      codeg.commands.register("sync", () => "synced")
      codeg.hooks.on("prompt.before", () => null)
    })
    const host = createTestHost({
      extension: { id: "acme.jira" },
      grantedCapabilities: ["hooks:prompt"],
      settings: { team: "a" },
      locale: "zh-CN",
    })
    const result = await host.load(defineExtension({ activate }))
    expect(result).toEqual({
      handlers: { commands: ["sync"], hooks: ["prompt.before"] },
      hookScopedCalls: true,
    })
    expect(host.initializeResult).toEqual(result)
    const codeg = activate.mock.calls[0]?.[0]
    expect(codeg?.extension.id).toBe("acme.jira")
    expect(codeg?.extension.instance).toBe("acme.jira")
    expect(codeg?.locale).toBe("zh-CN")
    expect(codeg?.settings.initial).toEqual({ team: "a" })
    expect(codeg?.grantedCapabilities).toEqual(["hooks:prompt"])
    await expect(host.load(defineExtension({ activate }))).rejects.toThrow(
      /already/
    )
    await host.unload()
  })

  it("runHook returns the hook's output", async () => {
    const host = createTestHost({ grantedCapabilities: ["hooks:prompt"] })
    await host.load(
      defineExtension({
        activate(codeg) {
          codeg.hooks.on("prompt.before", (input) =>
            input.text.includes("PROJ-1")
              ? { append: [{ text: "PROJ-1: Login fails", visible: false }] }
              : null
          )
        },
      })
    )
    await expect(host.runHook("prompt.before", PROMPT)).resolves.toEqual({
      append: [{ text: "PROJ-1: Login fails", visible: false }],
    })
    await expect(
      host.runHook("prompt.before", { ...PROMPT, text: "hello" })
    ).resolves.toBeNull()
    // A hook the extension does not handle changes nothing.
    await expect(
      host.runHook("hostTool.before", {
        agent: "claude_code",
        tool: { kind: "writeFile", path: "/tmp/x" },
      })
    ).resolves.toBeNull()
  })

  it("emit waits for the event handlers", async () => {
    const seen: string[] = []
    const host = createTestHost({ grantedCapabilities: ["events:task"] })
    await host.load(
      defineExtension({
        activate(codeg) {
          codeg.events.on("task.changed", async (payload) => {
            await new Promise((resolve) => setTimeout(resolve, 5))
            seen.push(payload.taskId)
          })
        },
      })
    )
    await host.emit("task.changed", {
      taskId: "t-1",
      folderId: "3",
      change: "updated",
      status: "todo",
    })
    expect(seen).toEqual(["t-1"])
  })

  it("invokeCommand, requestPanel and callTool reach their handlers", async () => {
    const host = createTestHost()
    await host.load(
      defineExtension({
        activate(codeg) {
          codeg.commands.register("sync", (args, context) => ({
            args,
            command: context.command,
          }))
          codeg.panels.handle("board", {
            refresh: (input, context) => ({
              input,
              panel: context.panel,
              name: context.name,
              where: context.where,
            }),
          })
          codeg.tools.handle("search-issues", (input, context) => ({
            input,
            tool: context.tool,
            conversationId: context.conversationId ?? null,
          }))
        },
      })
    )
    await expect(host.invokeCommand("sync", { full: true })).resolves.toEqual({
      args: { full: true },
      command: "sync",
    })
    await expect(
      host.requestPanel("board", "refresh", { page: 2 }, { folderId: "3" })
    ).resolves.toEqual({
      input: { page: 2 },
      panel: "board",
      name: "refresh",
      where: { folderId: "3" },
    })
    await expect(
      host.callTool("search-issues", { query: "safari" }, "12")
    ).resolves.toEqual({
      input: { query: "safari" },
      tool: "search-issues",
      conversationId: "12",
    })
    await expect(host.invokeCommand("missing")).rejects.toMatchObject({
      code: ErrorCode.NotFound,
    })
  })

  it("requestContrib reaches the mount point handler for its kind and id", async () => {
    const { extension, codeg } = keeper()
    const host = createTestHost()
    await host.load(extension)
    // Registered after activate: Codeg does not need them in the handshake.
    const slash = codeg().contrib.handle(
      "slashCommand",
      "issue",
      (input, context) => ({
        kind: "insertText",
        text: `${context.kind}:${context.id}:${input.args}`,
      })
    )
    codeg().contrib.handle("attachmentSearch", "jira", (input) => ({
      items: [{ id: "PROJ-1", title: `match ${input.query}` }],
    }))
    expect(host.logs).toEqual([])

    await expect(
      host.requestContrib("slashCommand", "issue", {
        args: "PROJ-1",
        draft: "/issue PROJ-1",
      })
    ).resolves.toEqual({
      kind: "insertText",
      text: "slashCommand:issue:PROJ-1",
    })
    await expect(
      host.requestContrib("attachmentSearch", "jira", { query: "login" })
    ).resolves.toEqual({ items: [{ id: "PROJ-1", title: "match login" }] })
    // Another kind with the same id, or another id, has no handler.
    await expect(
      host.requestContrib("attachmentResolve", "jira", { itemId: "PROJ-1" })
    ).rejects.toMatchObject({ code: ErrorCode.NotFound })
    slash.dispose()
    await expect(
      host.requestContrib("slashCommand", "issue", { args: "", draft: "/" })
    ).rejects.toMatchObject({ code: ErrorCode.NotFound })
    // An input is required (the handler would read it); `usageReport` has
    // none to give, so an absent one is `{}`.
    codeg().contrib.handle("slashCommand", "issue", () => ({ kind: "clear" }))
    await expect(
      host.requestContrib(
        "slashCommand",
        "issue",
        undefined as unknown as SlashCommandInput
      )
    ).rejects.toMatchObject({ code: ErrorCode.InvalidParams })
    codeg().contrib.handle(
      "usageReport",
      "quota",
      (input) =>
        ({
          accounts: [],
          echo: input,
        }) as never
    )
    await expect(
      host.requestContrib("usageReport", "quota", undefined as never)
    ).resolves.toMatchObject({ echo: {} })
    // The handshake lists no contrib handlers.
    expect(host.initializeResult).toEqual({
      handlers: {},
      hookScopedCalls: true,
    })
    expect(() =>
      codeg().contrib.handle("nope" as never, "x", () => null as never)
    ).toThrow(CodegError)
  })

  it("records host calls with their params and outcome", async () => {
    const { extension, codeg } = keeper()
    const host = createTestHost({ grantedCapabilities: ["conversations:read"] })
    await host.load(extension)
    host.mock("conversations/get", { id: "12" } as never)
    await codeg().conversations.get({ id: "12" })
    await codeg().storage.set({ key: "cache", value: [1] })
    await codeg()
      .tasks.list()
      .catch(() => undefined)
    codeg().log.info("done")
    // Let the notification arrive.
    await host.invokeCommand("none").catch(() => undefined)
    expect(
      host.calls().map((call) => [call.method, call.inHook, call.outcome])
    ).toEqual([
      ["conversations/get", false, { ok: true, result: { id: "12" } }],
      ["storage/set", false, { ok: true, result: {} }],
      [
        "tasks/list",
        false,
        {
          ok: false,
          error: {
            code: ErrorCode.CapabilityDenied,
            message: expect.stringContaining("tasks:read"),
          },
        },
      ],
      ["log", false, { ok: true, result: null }],
    ])
    expect(host.calls("storage/set")[0]?.params).toEqual({
      key: "cache",
      value: [1],
    })
    host.clearRecords()
    expect(host.calls()).toEqual([])
    expect(host.storage.get("cache")).toEqual([1])
  })

  it("answers a mocked method with the mock's value or function result", async () => {
    const { extension, codeg } = keeper()
    const host = createTestHost({ grantedCapabilities: ["folders:read"] })
    await host.load(extension)
    host.mock("git/head", { isRepo: true, branch: "main" } as never)
    await expect(codeg().git.head({ folderId: "3" })).resolves.toEqual({
      isRepo: true,
      branch: "main",
    })
    host.mock("folders/get", async (params, call) => {
      expect(call.method).toBe("folders/get")
      if (params.id === "404") {
        throw new CodegError(ErrorCode.NotFound, "no folder 404")
      }
      return { id: params.id, name: "codeg" } as never
    })
    await expect(codeg().folders.get({ id: "3" })).resolves.toEqual({
      id: "3",
      name: "codeg",
    })
    await expect(codeg().folders.get({ id: "404" })).rejects.toMatchObject({
      code: ErrorCode.NotFound,
      message: "no folder 404",
    })
    // A later mock replaces the earlier one.
    host.mock("git/head", { isRepo: false } as never)
    await expect(codeg().git.head({ folderId: "3" })).resolves.toEqual({
      isRepo: false,
    })
  })

  it("fails an unmocked method with unavailable", async () => {
    const { extension, codeg } = keeper()
    const host = createTestHost({ grantedCapabilities: ["agents:read"] })
    await host.load(extension)
    const error: unknown = await codeg()
      .agents.list()
      .catch((e: unknown) => e)
    expect(error).toBeInstanceOf(CodegError)
    expect(error).toMatchObject({ code: ErrorCode.Unavailable })
    expect((error as CodegError).message).toContain('host.mock("agents/list"')
  })

  it("denies a method whose capability was not granted", async () => {
    const { extension, codeg } = keeper()
    const host = createTestHost({ grantedCapabilities: ["conversations:read"] })
    await host.load(extension)
    host.mock("conversations/sendPrompt", { kind: "sent" } as never)
    await expect(
      codeg().conversations.sendPrompt({ id: "12", text: "hi" })
    ).rejects.toMatchObject({ code: ErrorCode.CapabilityDenied })
    // Methods everyone has need no capability.
    await expect(codeg().storage.keys()).resolves.toEqual({ keys: [] })
  })

  it("fails a mutating call made inside a hook with invalid_state", async () => {
    let failure: unknown
    const host = createTestHost({
      grantedCapabilities: ["hooks:prompt", "tasks:write", "tasks:read"],
    })
    host.mock("tasks/list", { tasks: [] } as never)
    await host.load(
      defineExtension({
        activate(codeg) {
          codeg.hooks.on("prompt.before", async () => {
            await codeg.tasks.list()
            failure = await codeg.tasks
              .create({ folderId: "3", title: "x", prompt: "y" })
              .catch((error: unknown) => error)
            return {}
          })
        },
      })
    )
    await expect(host.runHook("prompt.before", PROMPT)).resolves.toEqual({})
    expect(failure).toMatchObject({ code: ErrorCode.InvalidState })
    // The read-only call went through, made inside the hook.
    expect(host.calls("tasks/list")[0]?.inHook).toBe(true)
    host.assertNotCalled("tasks/create")
  })

  it("holds only the hook handler's own calls to the hook rule", async () => {
    let release: () => void = () => undefined
    const host = createTestHost({
      grantedCapabilities: [
        "hooks:prompt",
        "conversations:write",
        "tasks:read",
      ],
    })
    host.mock("tasks/list", { tasks: [] } as never)
    host.mock("conversations/sendPrompt", { kind: "sent" } as never)
    await host.load(
      defineExtension({
        activate(codeg) {
          codeg.hooks.on("prompt.before", async () => {
            await new Promise<void>((resolve) => {
              release = resolve
            })
            await codeg.tasks.list()
            return {}
          })
          codeg.events.on("turn.completed", async (event) => {
            await codeg.conversations.sendPrompt({
              id: event.conversationId ?? "",
              text: "next",
            })
          })
        },
      })
    )
    const hook = host.runHook("prompt.before", PROMPT)
    // An event handler sends a prompt while the hook's handler waits.
    await host.emit("turn.completed", {
      conversationId: "12",
      agent: "claude_code",
      origin: "prompt",
      stopReason: "end_turn",
    })
    release()
    await expect(hook).resolves.toEqual({})
    expect(
      host.calls().map((call) => [call.method, call.inHook, call.outcome.ok])
    ).toEqual([
      ["conversations/sendPrompt", false, true],
      ["tasks/list", true, true],
    ])
  })

  it("keeps storage and secrets in memory", async () => {
    const { extension, codeg } = keeper()
    const host = createTestHost({ secrets: { token: "s3cret" } })
    await host.load(extension)
    await expect(codeg().storage.get({ key: "a" })).resolves.toEqual({
      found: false,
    })
    await codeg().storage.set({ key: "a", value: { n: 1 } })
    await codeg().storage.set({ key: "b", value: 2 })
    await expect(codeg().storage.get({ key: "a" })).resolves.toEqual({
      found: true,
      value: { n: 1 },
    })
    await expect(codeg().storage.keys({ prefix: "a" })).resolves.toEqual({
      keys: ["a"],
    })
    await expect(codeg().storage.delete({ key: "b" })).resolves.toEqual({
      deleted: true,
    })
    expect([...host.storage.keys()]).toEqual(["a"])
    await expect(codeg().secrets.get({ key: "token" })).resolves.toEqual({
      value: "s3cret",
    })
    await codeg().secrets.set({ key: "refresh", value: "r1" })
    expect(host.secrets.get("refresh")).toBe("r1")
    await expect(codeg().secrets.delete({ key: "nope" })).resolves.toEqual({
      deleted: false,
    })
  })

  it("assertCalled matches params deeply and fails with a readable message", async () => {
    const { extension, codeg } = keeper()
    const host = createTestHost()
    await host.load(extension)
    await codeg().storage.set({ key: "cache", value: { issues: [1, 2] } })
    await codeg().storage.set({ key: "other", value: 1 })
    const call = host.assertCalled("storage/set", {
      key: "cache",
      value: { issues: [1, 2] },
    })
    expect(call.params).toEqual({ key: "cache", value: { issues: [1, 2] } })
    expect(host.assertCalled("storage/set").params).toEqual({
      key: "other",
      value: 1,
    })
    expect(() =>
      host.assertCalled("storage/set", { value: { issues: [1] } })
    ).toThrow(/storage\/set[\s\S]*"issues":\[1\][\s\S]*"key":"cache"/)
    expect(() => host.assertCalled("storage/get")).toThrow(
      /never called.*storage\/set/
    )
    expect(() => host.assertNotCalled("storage/set")).toThrow(/2 time/)
  })

  it("tracks status bar items and nav badges including initial values", async () => {
    const host = createTestHost()
    let saved: Codeg | undefined
    await host.load(
      defineExtension({
        activate(c) {
          saved = c
          c.statusBar.set("blocked", { text: "0 blocked" })
          c.nav.setBadge("board", 3)
        },
      })
    )
    expect(host.statusBar.get("blocked")).toEqual({
      id: "blocked",
      text: "0 blocked",
    })
    expect(host.navBadges.get("board")).toEqual({ panel: "board", count: 3 })
    saved?.statusBar.set("blocked", {
      text: "1 blocked",
      compactText: "1",
      tone: "warning",
    })
    saved?.nav.setBadge("board", 0)
    saved?.panels.post("issue", { state: { "/status": "Done" } })
    // A round trip lets the notifications arrive.
    await host.invokeCommand("none").catch(() => undefined)
    expect(host.statusBar.get("blocked")).toEqual({
      id: "blocked",
      text: "1 blocked",
      compactText: "1",
      tone: "warning",
    })
    expect(host.navBadges.get("board")).toEqual({ panel: "board", count: 0 })
    expect(host.panelPosts).toEqual([
      { panel: "issue", state: { "/status": "Done" } },
    ])
  })

  it("setLocale sends locale/changed and the status bar follows it", async () => {
    const host = createTestHost({ locale: "en" })
    await host.load(
      defineExtension({
        activate(c) {
          const show = (): void =>
            c.statusBar.set("blocked", {
              text: c.locale === "zh-CN" ? "今日拦截 0" : "0 blocked today",
            })
          show()
          c.onDidChangeLocale(show)
        },
      })
    )
    expect(host.statusBar.get("blocked")?.text).toBe("0 blocked today")
    await host.setLocale("zh-CN")
    await host.invokeCommand("none").catch(() => undefined)
    expect(host.statusBar.get("blocked")?.text).toBe("今日拦截 0")
  })

  it("migrateSettings drives a migrate-mode extension", async () => {
    const activate = vi.fn()
    const host = createTestHost({
      mode: "migrate",
      settings: { team: "a", token: "t" },
      secrets: { token: "t" },
    })
    const result = await host.load(
      defineExtension({
        activate,
        migrateSettings(params) {
          return { teams: [params.value.team], fromVersion: params.fromVersion }
        },
      })
    )
    expect(result).toEqual({ handlers: {}, hookScopedCalls: true })
    expect(activate).not.toHaveBeenCalled()
    await expect(
      host.migrateSettings({
        fromVersion: 1,
        value: { team: "a" },
        setSecretKeys: ["token"],
      })
    ).resolves.toEqual({ value: { teams: ["a"], fromVersion: 1 } })
    await host.unload()
  })

  it("reports every secret setting in migrate mode, with or without a value", async () => {
    const host = createTestHost({
      mode: "migrate",
      settings: { team: "a", token: "t", webhook: "w" },
      secrets: { token: "t" },
      secretSettingKeys: ["webhook"],
    })
    let seen: Readonly<InitializeParams> | undefined
    await host.load(
      defineExtension({
        activate: vi.fn(),
        migrateSettings(params) {
          seen = initializeParams()
          return { ...params.value, webhook: "copied" }
        },
      })
    )
    await expect(
      host.migrateSettings({ fromVersion: 1, value: { team: "a" } })
    ).rejects.toMatchObject({
      code: ErrorCode.InternalError,
      data: { secretKeys: ["webhook"] },
    })
    expect(seen?.setSecretKeys).toEqual(["token"])
    expect(seen?.secretSettingKeys).toEqual(["token", "webhook"])
    // Neither secret setting is sent as a plain setting.
    expect(seen?.settings).toEqual({ team: "a" })
    await host.unload()
  })

  it("gives migrateSettings log and settings.get, and nothing else", async () => {
    const host = createTestHost({
      mode: "migrate",
      settings: { team: "a", token: "t" },
      secrets: { token: "t" },
    })
    let exposed: string[] = []
    await host.load(
      defineExtension({
        activate: vi.fn(),
        async migrateSettings(params, context) {
          exposed = Object.keys(context.codeg).sort()
          const current = await context.codeg.settings.get()
          context.codeg.log.info("migrating", { from: params.fromVersion })
          return { teams: [current.values.team] }
        },
      })
    )
    await expect(
      host.migrateSettings({ fromVersion: 1, value: { team: "a" } })
    ).resolves.toEqual({ value: { teams: ["a"] } })
    expect(exposed).toEqual(["log", "settings"])
    // The secret setting is left out of what settings/get returns.
    expect(host.assertCalled("settings/get").outcome).toEqual({
      ok: true,
      result: { values: { team: "a" } },
    })
    expect(host.logs).toEqual([
      { level: "info", message: "migrating", data: { from: 1 } },
    ])
    await host.unload()
  })
})
