import { describe, expect, it } from "vitest"

import {
  CodegError,
  defineExtension,
  ErrorCode,
  HOST_METHODS,
  type Codeg,
  type SettingsValues,
  type TurnCompletedEvent,
} from "../src/index.js"
import type { InitializeParams } from "../src/generated/types.js"
import { initParams, start, type Started } from "./helpers/pipe.js"

/** Starts an extension that keeps its `codeg` object. */
async function load(
  answer?: (method: string, params: unknown) => unknown,
  params?: InitializeParams
): Promise<{ codeg: Codeg; started: Started }> {
  let codeg: Codeg | undefined
  const started = start(
    defineExtension({
      activate(c) {
        codeg = c
      },
    }),
    answer
  )
  await started.handshake(params)
  if (codeg === undefined) throw new Error("activate did not run")
  return { codeg, started }
}

const TURN: TurnCompletedEvent = {
  conversationId: "12",
  agent: "claude_code",
  folderId: "3",
  origin: "prompt",
  stopReason: "end_turn",
}

describe("host api client", () => {
  it("has one namespaced method per HOST_METHODS entry", async () => {
    const { codeg } = await load()
    const table = codeg as unknown as Record<string, unknown>
    for (const spec of HOST_METHODS) {
      const name: string = spec.name
      const slash = name.indexOf("/")
      if (slash < 0) {
        expect(typeof table[name], name).toBe("function")
        continue
      }
      const namespace = table[name.slice(0, slash)] as
        Record<string, unknown> | undefined
      expect(typeof namespace?.[name.slice(slash + 1)], name).toBe("function")
    }
  })

  it("sends a request with the method's name and params", async () => {
    const { codeg, started } = await load((method) =>
      method === "conversations/sendPrompt"
        ? { kind: "sent", messageId: "m-12-8" }
        : { conversations: [] }
    )
    const result = await codeg.conversations.sendPrompt({
      id: "12",
      text: "Summarize the failing tests",
    })
    expect(result).toEqual({ kind: "sent", messageId: "m-12-8" })
    // A method whose params are all optional may be called without them.
    await codeg.conversations.list()
    expect(started.requests).toEqual([
      {
        method: "conversations/sendPrompt",
        params: { id: "12", text: "Summarize the failing tests" },
      },
      { method: "conversations/list", params: {} },
    ])
    const sent = started.fromExt.find(
      (m) => "method" in m && m.method === "conversations/sendPrompt"
    )
    expect(sent).toMatchObject({ jsonrpc: "2.0", id: expect.any(Number) })
    // The generic entry point sends the same.
    await codeg.call("conversations/sendPrompt", { id: "12", text: "again" })
    expect(started.requests).toHaveLength(3)
  })

  it("sends notifications without an id", async () => {
    const { codeg, started } = await load()
    codeg.ui.panelPost({ panel: "issue", state: { "/status": "Done" } })
    codeg.notify("ui/navBadge", { panel: "board", count: 1 })
    await started.flush()
    const notifications = started.fromExt.filter(
      (m) =>
        "method" in m &&
        (m.method === "ui/panelPost" || m.method === "ui/navBadge")
    )
    expect(notifications).toHaveLength(2)
    for (const message of notifications) expect("id" in message).toBe(false)
  })

  it("rejects with a CodegError carrying the host's code and data", async () => {
    const { codeg } = await load((method) => {
      throw new CodegError(
        ErrorCode.CapabilityDenied,
        `\`${method}\` needs the \`conversations:read\` capability`,
        { capability: "conversations:read" }
      )
    })
    const error: unknown = await codeg.conversations
      .get({ id: "12" })
      .catch((e: unknown) => e)
    expect(error).toBeInstanceOf(CodegError)
    expect(error).toMatchObject({
      code: ErrorCode.CapabilityDenied,
      data: { capability: "conversations:read" },
    })
    expect((error as CodegError).codeName).toBe("capability_denied")
  })

  it("has() is true for a method Codeg's API minor version offers", async () => {
    const { codeg } = await load()
    expect(codeg.has("conversations/sendPrompt")).toBe(true)
    expect(codeg.has("log")).toBe(true)
    expect(codeg.has("conversations/appendTimelineItem")).toBe(false)
  })

  it("has() is false for a method newer than Codeg's API minor version", async () => {
    const spec = HOST_METHODS.find((m) => m.name === "usage/summary") as
      { since: number } | undefined
    if (spec === undefined) throw new Error("usage/summary is in the table")
    const since = spec.since
    spec.since = 3
    try {
      const old = await load(
        undefined,
        initParams({ api: { major: 1, minor: 2 } })
      )
      expect(old.codeg.has("usage/summary")).toBe(false)
      expect(old.codeg.has("agents/list")).toBe(true)
      const current = await load(
        undefined,
        initParams({ api: { major: 1, minor: 3 } })
      )
      expect(current.codeg.has("usage/summary")).toBe(true)
    } finally {
      spec.since = since
    }
  })

  it("statusBar.set sends ui/statusBar with the item id", async () => {
    const { codeg, started } = await load()
    codeg.statusBar.set("blocked", { text: "2 blocked today", tone: "warning" })
    await started.flush()
    expect(started.sent).toEqual([
      {
        method: "ui/statusBar",
        params: { id: "blocked", text: "2 blocked today", tone: "warning" },
      },
    ])
  })

  it("nav.setBadge sends ui/navBadge", async () => {
    const { codeg, started } = await load()
    codeg.nav.setBadge("board", 5, "error")
    codeg.nav.setBadge("board", 0)
    await started.flush()
    expect(started.sent).toEqual([
      {
        method: "ui/navBadge",
        params: { panel: "board", count: 5, tone: "error" },
      },
      { method: "ui/navBadge", params: { panel: "board", count: 0 } },
    ])
  })

  it("panels.post sends ui/panelPost", async () => {
    const { codeg, started } = await load()
    const spec = {
      root: "card",
      elements: { card: { type: "Card", props: { title: "PROJ-123" } } },
    }
    codeg.panels.post("issue", { spec, state: { "/status": "In Progress" } })
    await started.flush()
    expect(started.sent).toEqual([
      {
        method: "ui/panelPost",
        params: { spec, state: { "/status": "In Progress" }, panel: "issue" },
      },
    ])
  })

  it("log levels send the log notification", async () => {
    const { codeg, started } = await load()
    codeg.log.warn("rate limited", { retryAfter: 30 })
    codeg.log.debug("polling")
    codeg.log({ level: "error", message: "gave up" })
    await started.flush()
    expect(started.sent).toEqual([
      {
        method: "log",
        params: {
          level: "warn",
          message: "rate limited",
          data: { retryAfter: 30 },
        },
      },
      { method: "log", params: { level: "debug", message: "polling" } },
      { method: "log", params: { level: "error", message: "gave up" } },
    ])
  })

  it("settings.onDidChange is called on settings/changed", async () => {
    const { codeg, started } = await load(
      undefined,
      initParams({ settings: { team: "a" } })
    )
    const seen: SettingsValues[] = []
    const dropped: SettingsValues[] = []
    codeg.settings.onDidChange((values) => seen.push(values))
    codeg.settings.onDidChange((values) => dropped.push(values)).dispose()
    started.host.notify("settings/changed", { values: { team: "b" } })
    await started.flush()
    expect(seen).toEqual([{ values: { team: "b" } }])
    expect(dropped).toEqual([])
    // `initial` keeps the values the process started with.
    expect(codeg.settings.initial).toEqual({ team: "a" })
  })

  it("onDidChangeLocale follows locale/changed, and codeg.locale with it", async () => {
    const { codeg, started } = await load(
      undefined,
      initParams({ locale: "en" })
    )
    expect(codeg.locale).toBe("en")
    const seen: string[] = []
    const dropped: string[] = []
    codeg.onDidChangeLocale((locale) => seen.push(`${locale}/${codeg.locale}`))
    codeg.onDidChangeLocale((locale) => dropped.push(locale)).dispose()
    started.host.notify("locale/changed", { locale: "zh-CN" })
    // The same language again changes nothing.
    started.host.notify("locale/changed", { locale: "zh-CN" })
    started.host.notify("locale/changed", { locale: "ja" })
    await started.flush()
    expect(seen).toEqual(["zh-CN/zh-CN", "ja/ja"])
    expect(dropped).toEqual([])
    expect(codeg.locale).toBe("ja")
  })

  it("ignores a locale/changed without a language, and logs a failing listener", async () => {
    const { codeg, started } = await load()
    codeg.onDidChangeLocale(() => {
      throw new Error("relabel broke")
    })
    started.host.notify("locale/changed", {})
    await started.flush()
    expect(codeg.locale).toBe("en")
    started.host.notify("locale/changed", { locale: "fr" })
    await started.flush()
    expect(codeg.locale).toBe("fr")
    const errors = started.sent.filter(
      (s) =>
        s.method === "log" && JSON.stringify(s.params).includes("relabel broke")
    )
    expect(errors).toHaveLength(1)
  })

  it("logs an async settings.onDidChange listener's rejection", async () => {
    const { codeg, started } = await load()
    codeg.settings.onDidChange(async () => {
      await Promise.resolve()
      throw new Error("refresh broke")
    })
    started.host.notify("settings/changed", { values: { team: "b" } })
    await started.flush()
    await started.flush()
    const errors = started.sent.filter(
      (s) => s.method === "log" && JSON.stringify(s.params).includes("broke")
    )
    expect(errors).toHaveLength(1)
  })
})

describe("events", () => {
  it("delivers event/deliver to every handler of the event", async () => {
    const got: string[] = []
    const started = start(
      defineExtension({
        activate(codeg) {
          codeg.events.on("turn.completed", async (payload, event) => {
            await Promise.resolve()
            got.push(`a:${event}:${payload.conversationId ?? ""}`)
          })
          codeg.events.on("turn.completed", (payload) => {
            got.push(`b:${payload.stopReason}`)
          })
          codeg.events.on("task.changed", () => {
            got.push("task")
          })
        },
      })
    )
    await started.handshake()
    started.host.notify("event/deliver", {
      event: "turn.completed",
      payload: TURN,
    })
    await started.flush()
    await started.runtime.settled()
    expect(got.sort()).toEqual(["a:turn.completed:12", "b:end_turn"])
  })

  it("keeps delivering after a handler throws", async () => {
    const got: string[] = []
    const started = start(
      defineExtension({
        activate(codeg) {
          codeg.events.on("turn.completed", () => {
            throw new Error("first handler broke")
          })
          codeg.events.on("turn.completed", () => {
            got.push("second")
          })
        },
      })
    )
    await started.handshake()
    for (let i = 0; i < 2; i++) {
      started.host.notify("event/deliver", {
        event: "turn.completed",
        payload: TURN,
      })
    }
    await started.flush()
    await started.runtime.settled()
    await started.flush()
    expect(got).toEqual(["second", "second"])
    const errors = started.sent.filter(
      (s) => s.method === "log" && JSON.stringify(s.params).includes("broke")
    )
    expect(errors).toHaveLength(2)
  })
})
