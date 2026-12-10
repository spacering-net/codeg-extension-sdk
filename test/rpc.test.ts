import { describe, expect, it } from "vitest"

import { CodegError, ErrorCode, PROTOCOL } from "../src/index.js"
import { lineChannel } from "../src/internal/stdio.js"
import {
  encodeLine,
  JsonRpcConnection,
  LineDecoder,
} from "../src/internal/rpc.js"
import { fakeLines } from "./helpers/lines.js"
import { connectedPair, settle } from "./helpers/pipe.js"
import { sampleNames, sampleText } from "./helpers/samples.js"

/** A connection over fake stdio lines, as `runOverStdio` builds it. */
function overLines() {
  const lines = fakeLines()
  const protocolErrors: unknown[] = []
  const connection = new JsonRpcConnection(
    lineChannel(lines.transport, {
      onProtocolError: (error) => protocolErrors.push(error),
    }),
    { onProtocolError: (error) => protocolErrors.push(error) }
  )
  return { lines, connection, protocolErrors }
}

function parsed(line: string): Record<string, unknown> {
  return JSON.parse(line) as Record<string, unknown>
}

/** How the contract classifies a message (`Message::from_value`). */
function kindOf(message: unknown): string {
  if (message === null || typeof message !== "object") return "invalid"
  const m = message as Record<string, unknown>
  if ("method" in m) {
    return "id" in m && m.id !== null ? "request" : "notification"
  }
  if ("result" in m || "error" in m) return "response"
  return "invalid"
}

describe("rpc: NDJSON framing", () => {
  it("splits a byte stream into lines on \\n and drops a trailing \\r", () => {
    const decoder = new LineDecoder(PROTOCOL.maxMessageBytes)
    const bytes = new TextEncoder().encode('{"a":1}\r\n{"b":"é"}\n\n')
    expect(decoder.push(bytes)).toEqual(['{"a":1}', '{"b":"é"}'])
    expect(decoder.push("x\r")).toEqual([])
    expect(decoder.push("\ny\n")).toEqual(["x", "y"])
    expect(decoder.finish()).toBeUndefined()
  })

  it("keeps a partial line until its line break arrives", () => {
    const decoder = new LineDecoder(PROTOCOL.maxMessageBytes)
    const bytes = new TextEncoder().encode('{"text":"héllo"}\n')
    // Split inside the two-byte "é".
    const cut = bytes.indexOf(0xc3) + 1
    expect(decoder.push(bytes.subarray(0, cut))).toEqual([])
    expect(decoder.push(bytes.subarray(cut))).toEqual(['{"text":"héllo"}'])
    expect(decoder.push('{"rest":')).toEqual([])
    expect(decoder.finish()).toBe('{"rest":')
  })

  it("reports and skips a line longer than PROTOCOL.maxMessageBytes", () => {
    const sizes: number[] = []
    const decoder = new LineDecoder(PROTOCOL.maxMessageBytes, (size) =>
      sizes.push(size)
    )
    const long = "a".repeat(PROTOCOL.maxMessageBytes + 2)
    // Fed in two chunks: reported once, the rest skipped up to the break.
    expect(decoder.push(long.slice(0, 10))).toEqual([])
    expect(decoder.push(long.slice(10))).toEqual([])
    expect(sizes).toHaveLength(1)
    expect(decoder.push('xyz\n{"ok":true}\n')).toEqual(['{"ok":true}'])
    expect(sizes).toHaveLength(1)
    // Exactly at the limit is fine.
    const atLimit = "b".repeat(PROTOCOL.maxMessageBytes)
    expect(decoder.push(`${atLimit}\n`)).toEqual([atLimit])
  })

  it("refuses to send a message larger than PROTOCOL.maxMessageBytes", async () => {
    const { host, ext } = connectedPair()
    host.onNotification("log", () => undefined)
    const huge = "x".repeat(PROTOCOL.maxMessageBytes)
    expect(() => ext.notify("log", { message: huge })).toThrow(CodegError)
    await expect(
      ext.request("storage/set", { value: huge })
    ).rejects.toMatchObject({ code: ErrorCode.InvalidRequest })
    expect(() =>
      encodeLine({ jsonrpc: "2.0", method: "log", params: { message: huge } })
    ).toThrow(/exceeds/)
    // A message under the limit still goes out.
    expect(encodeLine({ jsonrpc: "2.0", method: "exit" })).toBe(
      '{"jsonrpc":"2.0","method":"exit"}'
    )
  })

  it("answers a line that is not JSON with parse_error and id null", async () => {
    const { lines } = overLines()
    lines.feed("{not json")
    const line = await lines.waitFor((text) => text.includes('"error"'))
    expect(parsed(line)).toMatchObject({
      jsonrpc: "2.0",
      id: null,
      error: { code: ErrorCode.ParseError },
    })
  })

  it("answers a request for an unknown method with method_not_found", async () => {
    const { lines } = overLines()
    lines.feed(JSON.stringify({ jsonrpc: "2.0", id: 4, method: "nope/nope" }))
    const line = await lines.waitFor((text) => text.includes('"id":4'))
    expect(parsed(line)).toMatchObject({
      id: 4,
      error: { code: ErrorCode.MethodNotFound },
    })
  })

  it("ignores a response to an id it is not waiting for", async () => {
    const { lines, connection, protocolErrors } = overLines()
    lines.feed(JSON.stringify({ jsonrpc: "2.0", id: 99, result: { ok: true } }))
    await settle()
    expect(lines.written).toEqual([])
    expect(protocolErrors).toHaveLength(1)
    // The connection still works.
    connection.onRequest("ping", () => "pong")
    lines.feed(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }))
    const line = await lines.waitFor((text) => text.includes('"id":1'))
    expect(parsed(line)).toEqual({ jsonrpc: "2.0", id: 1, result: "pong" })
  })

  it("accepts integer and string request ids", async () => {
    const { lines, connection } = overLines()
    connection.onRequest("echo", (params) => params)
    lines.feed(
      JSON.stringify({
        jsonrpc: "2.0",
        id: 7,
        method: "echo",
        params: { n: 1 },
      })
    )
    lines.feed(
      JSON.stringify({
        jsonrpc: "2.0",
        id: "7",
        method: "echo",
        params: { n: 2 },
      })
    )
    const numeric = await lines.waitFor((text) => text.includes('"id":7,'))
    const text = await lines.waitFor((line) => line.includes('"id":"7"'))
    expect(parsed(numeric)).toEqual({ jsonrpc: "2.0", id: 7, result: { n: 1 } })
    expect(parsed(text)).toEqual({ jsonrpc: "2.0", id: "7", result: { n: 2 } })
    // A fractional id cannot be read: answered with id null.
    lines.feed(JSON.stringify({ jsonrpc: "2.0", id: 1.5, method: "echo" }))
    const bad = await lines.waitFor((line) => line.includes('"id":null'))
    expect(parsed(bad)).toMatchObject({
      error: { code: ErrorCode.InvalidRequest },
    })
  })

  it("decodes every protocol sample the contract ships", () => {
    const names = sampleNames("protocol-")
    expect(names.length).toBeGreaterThanOrEqual(24)
    const expected: Record<string, string> = {
      "protocol-cancel.json": "notification",
      "protocol-error.json": "response",
      "protocol-exit.json": "notification",
      "protocol-initialized.json": "notification",
      "protocol-log.json": "notification",
      "protocol-event-deliver.json": "notification",
      "protocol-settings-changed.json": "notification",
      "protocol-locale-changed.json": "notification",
      "protocol-nav-badge.json": "notification",
      "protocol-panel-post.json": "notification",
      "protocol-status-bar.json": "notification",
      "protocol-hook-run-result.json": "response",
      "protocol-host-call-result.json": "response",
      "protocol-initialize-result.json": "response",
      "protocol-settings-migrate-result.json": "response",
    }
    for (const name of names) {
      const decoder = new LineDecoder(PROTOCOL.maxMessageBytes)
      // Samples are pretty-printed; on the wire a message is one line.
      const wire = JSON.stringify(JSON.parse(sampleText(name)))
      const lines = decoder.push(`${wire}\r\n`)
      expect(lines, name).toHaveLength(1)
      const message: unknown = JSON.parse(lines[0] ?? "")
      expect((message as { jsonrpc?: string }).jsonrpc, name).toBe("2.0")
      expect(kindOf(message), name).toBe(expected[name] ?? "request")
      // And the SDK writes it back as the same single line.
      expect(
        encodeLine(message as Parameters<typeof encodeLine>[0]),
        name
      ).toBe(wire)
    }
  })
})

describe("rpc: dispatch", () => {
  it("carries a request's hookRun tag in the envelope, not in params", async () => {
    const { host, ext, fromExt } = connectedPair()
    const seen: unknown[] = []
    host.onRequest("storage/get", (params, _signal, request) => {
      seen.push([params, request])
      return { found: false }
    })
    await ext.request("storage/get", { key: "a" }, undefined, 3)
    await ext.request("storage/get", { key: "b" })
    expect(fromExt).toEqual([
      {
        jsonrpc: "2.0",
        id: 1,
        method: "storage/get",
        params: { key: "a" },
        hookRun: 3,
      },
      { jsonrpc: "2.0", id: 2, method: "storage/get", params: { key: "b" } },
    ])
    expect(seen).toEqual([
      [{ key: "a" }, { id: 1, hookRun: 3 }],
      [{ key: "b" }, { id: 2 }],
    ])
  })

  it("keeps reading while a handler is still running", async () => {
    const { host, ext } = connectedPair()
    let release: () => void = () => undefined
    ext.onRequest(
      "slow",
      () =>
        new Promise<string>((resolve) => {
          release = () => resolve("slow done")
        })
    )
    ext.onRequest("fast", () => "fast done")
    const slow = host.request("slow", {})
    const fast = await host.request("fast", {})
    expect(fast).toBe("fast done")
    release()
    await expect(slow).resolves.toBe("slow done")
  })

  it("answers concurrent requests in completion order with matching ids", async () => {
    const lines = fakeLines()
    const connection = new JsonRpcConnection(lineChannel(lines.transport))
    const releases = new Map<number, () => void>()
    connection.onRequest("wait", (params) => {
      const n = (params as { n: number }).n
      return new Promise<number>((resolve) => {
        releases.set(n, () => resolve(n * 10))
      })
    })
    for (const n of [1, 2, 3]) {
      lines.feed(
        JSON.stringify({ jsonrpc: "2.0", id: n, method: "wait", params: { n } })
      )
    }
    await settle()
    expect(releases.size).toBe(3)
    for (const n of [3, 1, 2]) {
      releases.get(n)?.()
      await lines.waitFor((line) => line.includes(`"id":${n},`))
    }
    expect(lines.written.map(parsed)).toEqual([
      { jsonrpc: "2.0", id: 3, result: 30 },
      { jsonrpc: "2.0", id: 1, result: 10 },
      { jsonrpc: "2.0", id: 2, result: 20 },
    ])
  })

  it("answers a handler's CodegError with its code, message and data", async () => {
    const { host, ext } = connectedPair()
    ext.onRequest("fail", () => {
      throw new CodegError(ErrorCode.NotFound, "no such issue", { key: "P-1" })
    })
    const error: unknown = await host
      .request("fail", {})
      .catch((e: unknown) => e)
    expect(error).toBeInstanceOf(CodegError)
    expect(error).toMatchObject({
      code: ErrorCode.NotFound,
      message: "no such issue",
      data: { key: "P-1" },
    })
  })

  it("answers any other thrown error as internal_error", async () => {
    const lines = fakeLines()
    const connection = new JsonRpcConnection(lineChannel(lines.transport))
    connection.onRequest("boom", async () => {
      throw new TypeError("cannot read x of undefined")
    })
    lines.feed(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "boom" }))
    const line = await lines.waitFor((text) => text.includes('"id":1'))
    const answer = parsed(line)
    expect(answer).toEqual({
      jsonrpc: "2.0",
      id: 1,
      error: {
        code: ErrorCode.InternalError,
        message: "cannot read x of undefined",
      },
    })
    // No stack trace on the wire.
    expect(line).not.toContain("at ")
  })

  it("rejects every waiting request when the connection closes", async () => {
    const { host, ext } = connectedPair()
    ext.onRequest("never", () => new Promise(() => undefined))
    const first = host.request("never", {})
    const second = host.request("never", {})
    host.close({ code: ErrorCode.Unavailable, message: "stopped" })
    await expect(first).rejects.toMatchObject({
      code: ErrorCode.Unavailable,
      message: "stopped",
    })
    await expect(second).rejects.toBeInstanceOf(CodegError)
    await expect(host.request("never", {})).rejects.toBeInstanceOf(CodegError)
  })
})
