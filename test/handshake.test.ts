import { afterEach, describe, expect, it, vi } from "vitest"

import {
  CodegError,
  defineExtension,
  ErrorCode,
  initializeParams,
  type Codeg,
} from "../src/index.js"
import { runOverStdio } from "../src/internal/runtime.js"
import { initParams, settle, start } from "./helpers/pipe.js"

// Only `runOverStdio` is replaced, so that `defineExtension` can be watched
// starting on its own without reading this process's stdin.
vi.mock("../src/internal/runtime.js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../src/internal/runtime.js")>()
  return { ...actual, runOverStdio: vi.fn(() => Promise.resolve()) }
})

const noop = (): void => undefined

describe("handshake", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it("answers initialize after activate resolves", async () => {
    let release: () => void = noop
    const started = start(
      defineExtension({
        activate: () =>
          new Promise<void>((resolve) => {
            release = () => resolve()
          }),
      })
    )
    let answered = false
    const answer = started.host
      .request("initialize", initParams())
      .then((result) => {
        answered = true
        return result
      })
    await started.flush()
    await settle()
    expect(answered).toBe(false)
    release()
    await expect(answer).resolves.toEqual({
      handlers: {},
      hookScopedCalls: true,
    })
  })

  it("reports the registered commands, panels, hooks, events and tools in handlers", async () => {
    const started = start(
      defineExtension({
        async activate(codeg) {
          codeg.commands.register("sync", noop)
          codeg.panels.handle("board", "refresh", noop)
          codeg.panels.handle("issue", { load: noop, save: noop })
          // Registered asynchronously, still before activate settles.
          await Promise.resolve()
          codeg.hooks.on("prompt.before", noop)
          codeg.events.on("turn.completed", noop)
          codeg.events.on("turn.completed", noop)
          codeg.tools.handle("search-issues", noop)
        },
      })
    )
    const result = await started.handshake()
    expect(result).toEqual({
      handlers: {
        commands: ["sync"],
        panels: ["board", "issue"],
        hooks: ["prompt.before"],
        events: ["turn.completed"],
        tools: ["search-issues"],
      },
      hookScopedCalls: true,
    })
  })

  it("sends status bar and nav badge values set during activate with the initialize result", async () => {
    const started = start(
      defineExtension({
        activate(codeg) {
          codeg.statusBar.set("assigned", { text: "1" })
          codeg.statusBar.set("assigned", {
            text: "3",
            icon: "ticket",
            tone: "attention",
            command: { id: "open-board" },
          })
          codeg.nav.setBadge("board", 3)
          codeg.log.info("activated")
        },
      })
    )
    const result = await started.handshake()
    expect(result.statusBar).toEqual([
      {
        id: "assigned",
        text: "3",
        icon: "ticket",
        tone: "attention",
        command: { id: "open-board" },
      },
    ])
    expect(result.navBadges).toEqual([{ panel: "board", count: 3 }])
    // Not sent again as notifications; the log line waited for `initialized`.
    expect(started.sent).toEqual([
      { method: "log", params: { level: "info", message: "activated" } },
    ])
  })

  it("exposes the initialize params on the codeg object", async () => {
    let seen: Codeg | undefined
    const params = initParams({
      grantedCapabilities: ["conversations:read", "hooks:prompt"],
      settings: { baseUrl: "https://acme.atlassian.net" },
      locale: "zh-CN",
      platform: "darwin-aarch64",
    })
    const started = start(
      defineExtension({
        activate(codeg) {
          seen = codeg
        },
      })
    )
    await started.handshake(params)
    expect(seen?.extension).toEqual(params.extension)
    expect(seen?.api).toEqual({ major: 1, minor: 0 })
    expect(seen?.codegVersion).toBe("0.53.0")
    expect(seen?.locale).toBe("zh-CN")
    expect(seen?.platform).toBe("darwin-aarch64")
    expect(seen?.mode).toBe("normal")
    expect(seen?.grantedCapabilities).toEqual([
      "conversations:read",
      "hooks:prompt",
    ])
    expect(seen?.settings.initial).toEqual({
      baseUrl: "https://acme.atlassian.net",
    })
    expect(initializeParams()).toMatchObject({
      extension: params.extension,
      locale: "zh-CN",
    })
    expect(started.runtime.codeg).toBe(seen)
  })

  it("answers initialize with an error when activate throws", async () => {
    const coded = start(
      defineExtension({
        activate() {
          throw new CodegError(ErrorCode.Unavailable, "no token configured")
        },
      })
    )
    await expect(
      coded.host.request("initialize", initParams())
    ).rejects.toMatchObject({
      code: ErrorCode.Unavailable,
      message: "no token configured",
    })

    const plain = start(
      defineExtension({
        async activate() {
          await Promise.resolve()
          throw new Error("config file is broken")
        },
      })
    )
    await expect(
      plain.host.request("initialize", initParams())
    ).rejects.toMatchObject({
      code: ErrorCode.InternalError,
      message: "config file is broken",
    })
  })

  it("does not report handlers registered after activate resolved", async () => {
    let saved: Codeg | undefined
    const started = start(
      defineExtension({
        async activate(codeg) {
          saved = codeg
          await Promise.resolve()
          codeg.commands.register("early", noop)
        },
      })
    )
    const result = await started.handshake()
    saved?.commands.register("late", noop)
    saved?.hooks.on("prompt.before", noop)
    await started.flush()
    expect(result.handlers).toEqual({ commands: ["early"] })
    // The author is told why the late ones never run.
    const warnings = started.sent.filter((entry) => entry.method === "log")
    expect(warnings).toHaveLength(2)
    expect(JSON.stringify(warnings)).toContain("late")
  })

  it("does not call activate in migrate mode and answers settings/migrate", async () => {
    const activate = vi.fn()
    const started = start(
      defineExtension({
        activate,
        migrateSettings(params) {
          return { teams: [params.value.team] }
        },
      })
    )
    const result = await started.handshake(
      initParams({
        mode: "migrate",
        settings: { team: "a" },
        setSecretKeys: ["token"],
      })
    )
    expect(activate).not.toHaveBeenCalled()
    expect(result).toEqual({ handlers: {}, hookScopedCalls: true })
    await expect(
      started.host.request("settings/migrate", {
        fromVersion: 1,
        value: { team: "a" },
        setSecretKeys: ["token"],
      })
    ).resolves.toEqual({ value: { teams: ["a"] } })
    // Nothing but settings/migrate is served in this mode.
    await expect(
      started.host.request("command/invoke", { id: "sync" })
    ).rejects.toMatchObject({ code: ErrorCode.InvalidState })
  })

  it("rejects a migrated value that contains a secret setting", async () => {
    const started = start(
      defineExtension({
        activate: noop,
        migrateSettings(params) {
          return { ...params.value, token: "copied-secret" }
        },
      })
    )
    await started.handshake(
      initParams({ mode: "migrate", settings: { team: "a" } })
    )
    await expect(
      started.host.request("settings/migrate", {
        fromVersion: 1,
        value: { team: "a" },
        setSecretKeys: ["token"],
      })
    ).rejects.toMatchObject({
      code: ErrorCode.InternalError,
      data: { secretKeys: ["token"] },
    })
  })

  it("rejects a migrated value that contains a secret setting with no value", async () => {
    const started = start(
      defineExtension({
        activate: noop,
        migrateSettings(params) {
          return { ...params.value, webhook: "https://example.test/hook" }
        },
      })
    )
    // `webhook` is a secret field of the new schema that has no value yet:
    // only `secretSettingKeys` names it.
    await started.handshake(
      initParams({
        mode: "migrate",
        settings: { team: "a" },
        setSecretKeys: ["token"],
        secretSettingKeys: ["token", "webhook"],
      })
    )
    await expect(
      started.host.request("settings/migrate", {
        fromVersion: 1,
        value: { team: "a" },
        setSecretKeys: ["token"],
      })
    ).rejects.toMatchObject({
      code: ErrorCode.InternalError,
      data: { secretKeys: ["webhook"] },
    })
  })

  it("runs deactivate on shutdown and exits on exit", async () => {
    const deactivate = vi.fn(async () => {
      await Promise.resolve()
    })
    const started = start(defineExtension({ activate: noop, deactivate }))
    await started.handshake()
    let exited = false
    void started.runtime.done.then(() => {
      exited = true
    })
    await expect(started.host.request("shutdown", {})).resolves.toEqual({})
    expect(deactivate).toHaveBeenCalledTimes(1)
    expect(started.runtime.shutdownRequested).toBe(true)
    await settle()
    expect(exited).toBe(false)
    started.host.notify("exit", undefined)
    await started.flush()
    await started.runtime.done
    expect(exited).toBe(true)
  })

  it("starts on its own only when CODEG_EXTENSION_ID is set", () => {
    const run = vi.mocked(runOverStdio)
    run.mockClear()
    vi.stubEnv("CODEG_EXTENSION_ID", "")
    defineExtension({ activate: noop })
    expect(run).not.toHaveBeenCalled()

    vi.stubEnv("CODEG_EXTENSION_ID", "acme.test")
    const extension = defineExtension({ activate: noop })
    expect(run).toHaveBeenCalledTimes(1)
    expect(run.mock.calls[0]?.[0]).toBe(extension.definition)
    // Only one extension per process reads stdin.
    defineExtension({ activate: noop })
    expect(run).toHaveBeenCalledTimes(1)
  })
})
