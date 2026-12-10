import { describe, expect, it } from "vitest"

import {
  CodegError,
  defineExtension,
  ErrorCode,
  type Codeg,
  type Extension,
  type HookEvent,
  type PromptBeforeInput,
  type TurnCompletedEvent,
} from "../src/index.js"
import { normalizeHookOutput } from "../src/internal/runtime.js"
import { start, type Started } from "./helpers/pipe.js"

const PROMPT: PromptBeforeInput = {
  conversationId: "12",
  folderId: "3",
  agent: "claude_code",
  kind: "prompt",
  origin: { kind: "user" },
  text: "Fix PROJ-123",
  attachments: [{ id: "a1", kind: "image", name: "shot.png" }],
}

const INPUTS: Record<HookEvent, unknown> = {
  "session.open.before": {
    agent: "claude_code",
    folderId: "3",
    reason: "new",
    origin: { kind: "user" },
  },
  "prompt.before": PROMPT,
  "permission.request": {
    agent: "claude_code",
    requestId: "r-1",
    toolCall: { kind: "execute", title: "rm -rf build" },
    options: [
      { optionId: "o1", name: "Allow", kind: "allow_once" },
      { optionId: "o2", name: "Reject", kind: "reject_once" },
    ],
  },
  "hostTool.before": {
    agent: "claude_code",
    tool: { kind: "terminal", command: "rm", args: ["-rf", "/"] },
  },
  "worktree.create.before": {
    folderId: "3",
    repositoryPath: "/work/app",
    path: "/work/app-worktrees/feature",
    branch: "feature",
    origin: { kind: "user" },
  },
  "workspace.open.before": { path: "/work/app" },
  "conversation.create.before": {
    agent: "claude_code",
    folderId: "3",
    kind: "regular",
    title: "Fix PROJ-123",
  },
}

/** Starts an extension and runs one hook in it; resolves with the answer. */
async function runHook(
  extension: Extension,
  event: HookEvent,
  answer?: (method: string, params: unknown) => unknown
) {
  const started = start(extension, answer)
  // Codeg itself checks capabilities; the SDK does not.
  await started.handshake()
  const result = started.host.request("hook/run", {
    event,
    payload: INPUTS[event],
  })
  return { started, result }
}

describe("hooks: registration", () => {
  it("registers one handler per hook and replaces it on a second on()", async () => {
    const { result } = await runHook(
      defineExtension({
        activate(codeg) {
          const first = codeg.hooks.on("prompt.before", () => ({
            replace: "first",
          }))
          codeg.hooks.on("prompt.before", () => ({ replace: "second" }))
          // Disposing the replaced registration leaves the new one alone.
          first.dispose()
        },
      }),
      "prompt.before"
    )
    await expect(result).resolves.toEqual({ replace: "second" })
  })

  it("keeps a re-registration of the same function when the first is disposed", async () => {
    const handler = () => ({ replace: "kept" })
    const { result } = await runHook(
      defineExtension({
        activate(codeg) {
          const first = codeg.hooks.on("prompt.before", handler)
          codeg.hooks.on("prompt.before", handler)
          first.dispose()
        },
      }),
      "prompt.before"
    )
    await expect(result).resolves.toEqual({ replace: "kept" })
  })

  it("stops reporting a hook once its registration is disposed", async () => {
    let saved: Codeg | undefined
    const started = start(
      defineExtension({
        activate(codeg) {
          saved = codeg
          const prompt = codeg.hooks.on("prompt.before", () => ({}))
          codeg.hooks.on("hostTool.before", () => ({}))
          prompt.dispose()
          prompt.dispose()
        },
      })
    )
    const result = await started.handshake()
    expect(result.handlers.hooks).toEqual(["hostTool.before"])
    expect(saved).toBeDefined()
    // A hook with no handler (any more) answers "no change".
    await expect(
      started.host.request("hook/run", {
        event: "prompt.before",
        payload: PROMPT,
      })
    ).resolves.toBeNull()
  })

  it("refuses a hook name Codeg does not know", async () => {
    let thrown: unknown
    const started = start(
      defineExtension({
        activate(codeg) {
          try {
            codeg.hooks.on("prompt.after" as HookEvent, () => ({}))
          } catch (error) {
            thrown = error
          }
        },
      })
    )
    const result = await started.handshake()
    expect(thrown).toBeInstanceOf(CodegError)
    expect(thrown).toMatchObject({ code: ErrorCode.InvalidParams })
    expect(result.handlers.hooks).toBeUndefined()
    await expect(
      started.host.request("hook/run", { event: "prompt.after", payload: {} })
    ).rejects.toMatchObject({ code: ErrorCode.InvalidParams })
  })
})

describe("hooks: results", () => {
  it("answers null when the handler returns nothing", async () => {
    const { result } = await runHook(
      defineExtension({
        activate(codeg) {
          codeg.hooks.on("prompt.before", async () => {
            await Promise.resolve()
          })
        },
      }),
      "prompt.before"
    )
    await expect(result).resolves.toBeNull()
  })

  it("passes session.open.before env, mcp, instructions and deny through", async () => {
    const output = {
      env: { SENTRY_ORG: "acme" },
      mcp: [{ id: "sentry", enabled: true, env: { TOKEN: "t" } }],
      instructions: ["Link Sentry issues by id."],
      deny: { reason: "Sentry is down" },
    }
    const { result } = await runHook(
      defineExtension({
        activate(codeg) {
          codeg.hooks.on("session.open.before", (input) => {
            expect(input.reason).toBe("new")
            return output
          })
        },
      }),
      "session.open.before"
    )
    await expect(result).resolves.toEqual(output)
  })

  it("passes prompt.before replace, removeAttachments, append and deny through", async () => {
    const output = {
      replace: "Fix PROJ-123 (Safari login)",
      removeAttachments: ["a1"],
      append: [{ text: "PROJ-123: Login fails", visible: false }],
      deny: null,
    }
    const { result } = await runHook(
      defineExtension({
        activate(codeg) {
          codeg.hooks.on("prompt.before", (input) => {
            expect(input.text).toBe("Fix PROJ-123")
            return output
          })
        },
      }),
      "prompt.before"
    )
    await expect(result).resolves.toEqual(output)
  })

  it("passes permission.request decision and reason through", async () => {
    const { result } = await runHook(
      defineExtension({
        activate(codeg) {
          codeg.hooks.on("permission.request", (input) => ({
            decision: input.toolCall.title?.startsWith("rm")
              ? "reject_once"
              : "ask",
            reason: "Command Guard blocks rm -rf",
          }))
        },
      }),
      "permission.request"
    )
    await expect(result).resolves.toEqual({
      decision: "reject_once",
      reason: "Command Guard blocks rm -rf",
    })
  })

  it("passes hostTool.before deny through", async () => {
    const { result } = await runHook(
      defineExtension({
        activate(codeg) {
          codeg.hooks.on("hostTool.before", (input) =>
            input.tool.kind === "terminal" && input.tool.command === "rm"
              ? { deny: { reason: "rm is blocked" } }
              : {}
          )
        },
      }),
      "hostTool.before"
    )
    await expect(result).resolves.toEqual({ deny: { reason: "rm is blocked" } })
  })

  it("drops fields the hook does not take and logs them", async () => {
    const { started, result } = await runHook(
      defineExtension({
        activate(codeg) {
          codeg.hooks.on(
            "permission.request",
            () =>
              ({
                decision: "reject_once",
                reason: "no",
                replace: "nope",
              }) as never
          )
        },
      }),
      "permission.request"
    )
    await expect(result).resolves.toEqual({
      decision: "reject_once",
      reason: "no",
    })
    await started.flush()
    const logs = started.sent.filter((entry) => entry.method === "log")
    expect(logs).toHaveLength(1)
    expect(logs[0]?.params).toMatchObject({
      level: "warn",
      data: { hook: "permission.request", dropped: ["replace"] },
    })
    expect(
      normalizeHookOutput("hostTool.before", { deny: {}, env: {} })
    ).toEqual({ output: { deny: {} }, dropped: ["env"] })
  })

  it("answers an error when a field the hook takes has the wrong shape", async () => {
    // `deny` is not a decision (the ACP spelling is `reject_once`). Dropping
    // it would turn a broken result into a valid one that later extensions
    // could still allow; an error makes Codeg apply onError instead.
    const { result } = await runHook(
      defineExtension({
        activate(codeg) {
          codeg.hooks.on(
            "permission.request",
            () => ({ decision: "deny", reason: "no" }) as never
          )
        },
      }),
      "permission.request"
    )
    await expect(result).rejects.toMatchObject({
      code: ErrorCode.InternalError,
      data: { hook: "permission.request", invalid: ["decision"] },
    })
    expect(() =>
      normalizeHookOutput("prompt.before", { deny: { reason: null } })
    ).toThrow(CodegError)
  })

  it("answers an error when the handler returns something that is not an object", async () => {
    const { result } = await runHook(
      defineExtension({
        activate(codeg) {
          codeg.hooks.on("prompt.before", () => "replace me" as never)
        },
      }),
      "prompt.before"
    )
    await expect(result).rejects.toMatchObject({
      code: ErrorCode.InternalError,
    })
    expect(() => normalizeHookOutput("prompt.before", [1])).toThrow(CodegError)
  })

  it("answers an error when the handler throws", async () => {
    const { result } = await runHook(
      defineExtension({
        activate(codeg) {
          codeg.hooks.on("prompt.before", () => {
            throw new Error("Jira is unreachable")
          })
          codeg.hooks.on("hostTool.before", async () => {
            throw new CodegError(ErrorCode.RateLimited, "slow down")
          })
        },
      }),
      "prompt.before"
    )
    await expect(result).rejects.toMatchObject({
      code: ErrorCode.InternalError,
      message: "Jira is unreachable",
    })
  })
})

describe("hooks: re-entrancy", () => {
  it("fails a mutating host call made while a hook runs with invalid_state", async () => {
    let failure: unknown
    let later: Promise<unknown> | undefined
    const { started, result } = await runHook(
      defineExtension({
        activate(codeg) {
          codeg.hooks.on("prompt.before", async () => {
            failure = await codeg.conversations
              .sendPrompt({ id: "12", text: "again" })
              .catch((error: unknown) => error)
            // Started in the hook, run after its answer: allowed then.
            later = new Promise((resolve) => setTimeout(resolve, 0)).then(() =>
              codeg.tasks.create({
                folderId: "3",
                title: "Follow up",
                prompt: "Follow up on PROJ-123",
              })
            )
            return {}
          })
        },
      }),
      "prompt.before"
    )
    await expect(result).resolves.toEqual({})
    expect(failure).toBeInstanceOf(CodegError)
    expect(failure).toMatchObject({ code: ErrorCode.InvalidState })
    await later
    // The refused call never reached Codeg; the later one did.
    expect(started.requests.map((r) => r.method)).toEqual(["tasks/create"])
  })

  it("allows read-only calls, log, notify, storage, settings and secrets while a hook runs", async () => {
    const { started, result } = await runHook(
      defineExtension({
        activate(codeg) {
          codeg.hooks.on("prompt.before", async (input) => {
            await codeg.conversations.get({ id: input.conversationId ?? "" })
            await codeg.notify.toast({ message: "checking" })
            await codeg.storage.get({ key: "cache" })
            await codeg.storage.set({ key: "cache", value: 1 })
            await codeg.settings.get()
            await codeg.secrets.get({ key: "token" })
            await codeg.ui.openPanel({ panel: "board" })
            codeg.log.info("hook ran")
            codeg.statusBar.set("count", { text: "1" })
            return { append: [{ text: "context" }] }
          })
        },
      }),
      "prompt.before",
      (method) => (method === "storage/get" ? { found: false } : {})
    )
    await expect(result).resolves.toEqual({ append: [{ text: "context" }] })
    await started.flush()
    expect(started.requests.map((r) => r.method)).toEqual([
      "conversations/get",
      "notify/toast",
      "storage/get",
      "storage/set",
      "settings/get",
      "secrets/get",
      "ui/openPanel",
    ])
    expect(started.sent.map((s) => s.method)).toEqual(["log", "ui/statusBar"])
  })
})

describe("hooks: calls tagged with their hook/run", () => {
  const TURN: TurnCompletedEvent = {
    conversationId: "12",
    agent: "claude_code",
    folderId: "3",
    origin: "prompt",
    stopReason: "end_turn",
  }

  /** The id of the (only) `hook/run` the host sent. */
  function hookRunId(started: Started): unknown {
    const sent = started.fromHost.find(
      (message) => "method" in message && message.method === "hook/run"
    )
    return sent !== undefined && "id" in sent ? sent.id : undefined
  }

  /** The host requests the extension sent, each with its `hookRun` tag. */
  function tags(started: Started): [string, unknown][] {
    return started.fromExt.flatMap((message): [string, unknown][] =>
      "method" in message && "id" in message
        ? [[message.method, message.hookRun]]
        : []
    )
  }

  it("announces hookScopedCalls in the initialize result", async () => {
    const started = start(defineExtension({ activate() {} }))
    const result = await started.handshake()
    expect(result.hookScopedCalls).toBe(true)
  })

  it("tags the requests a hook handler makes, across awaits and timers, until it answers", async () => {
    let later: Promise<unknown> | undefined
    const { started, result } = await runHook(
      defineExtension({
        activate(codeg) {
          codeg.hooks.on("prompt.before", async () => {
            await codeg.conversations.get({ id: "12" })
            await Promise.resolve()
            await codeg.storage.get({ key: "a" })
            await new Promise<void>((resolve) => {
              setTimeout(() => {
                void codeg.storage
                  .set({ key: "b", value: 1 })
                  .then(() => resolve())
              }, 0)
            })
            codeg.log.info("notifications are not tagged")
            // Left running past the answer: no longer in the hook.
            later = new Promise((resolve) => setTimeout(resolve, 0)).then(() =>
              codeg.conversations.list()
            )
            return {}
          })
        },
      }),
      "prompt.before",
      (method) => (method === "storage/get" ? { found: false } : {})
    )
    await expect(result).resolves.toEqual({})
    await later
    await started.flush()
    const hookRun = hookRunId(started)
    expect(hookRun).toBeDefined()
    expect(tags(started)).toEqual([
      ["conversations/get", hookRun],
      ["storage/get", hookRun],
      ["storage/set", hookRun],
      ["conversations/list", undefined],
    ])
    const log = started.fromExt.find(
      (message) => "method" in message && message.method === "log"
    )
    expect(log).toBeDefined()
    expect(log !== undefined && "hookRun" in log).toBe(false)
  })

  it("does not tag requests an event handler makes while a hook runs", async () => {
    let release: () => void = () => undefined
    const started = start(
      defineExtension({
        activate(codeg) {
          codeg.hooks.on("prompt.before", async () => {
            await codeg.storage.get({ key: "before" })
            await new Promise<void>((resolve) => {
              release = resolve
            })
            await codeg.storage.get({ key: "after" })
            return {}
          })
          codeg.events.on("turn.completed", async (event) => {
            await codeg.conversations.sendPrompt({
              id: event.conversationId ?? "",
              text: "next",
            })
          })
        },
      }),
      (method) => (method === "storage/get" ? { found: false } : {})
    )
    await started.handshake()
    const result = started.host.request("hook/run", {
      event: "prompt.before",
      payload: PROMPT,
    })
    await started.flush()
    // The hook's handler is still waiting; an event arrives meanwhile.
    started.host.notify("event/deliver", {
      event: "turn.completed",
      payload: TURN,
    })
    await started.flush()
    await started.runtime.settled()
    release()
    await expect(result).resolves.toEqual({})
    await started.flush()
    const hookRun = hookRunId(started)
    expect(tags(started)).toEqual([
      ["storage/get", hookRun],
      ["conversations/sendPrompt", undefined],
      ["storage/get", hookRun],
    ])
  })

  it("tags each of two hooks running at once with its own hook/run", async () => {
    const releases: (() => void)[] = []
    const started = start(
      defineExtension({
        activate(codeg) {
          codeg.hooks.on("prompt.before", async (input) => {
            await new Promise<void>((resolve) => releases.push(resolve))
            await codeg.storage.get({ key: input.text })
            return {}
          })
        },
      }),
      () => ({ found: false })
    )
    await started.handshake()
    const first = started.host.request("hook/run", {
      event: "prompt.before",
      payload: { ...PROMPT, text: "first" },
    })
    const second = started.host.request("hook/run", {
      event: "prompt.before",
      payload: { ...PROMPT, text: "second" },
    })
    await started.flush()
    expect(releases).toHaveLength(2)
    // The second one first.
    releases[1]?.()
    await expect(second).resolves.toEqual({})
    releases[0]?.()
    await expect(first).resolves.toEqual({})
    await started.flush()
    const ids = started.fromHost.flatMap((message) =>
      "method" in message && "id" in message && message.method === "hook/run"
        ? [message.id]
        : []
    )
    expect(ids).toHaveLength(2)
    const sent = started.fromExt.flatMap((message): [unknown, unknown][] =>
      "method" in message && "id" in message
        ? [[(message.params as { key: string }).key, message.hookRun]]
        : []
    )
    expect(sent).toEqual([
      ["second", ids[1]],
      ["first", ids[0]],
    ])
  })
})
