import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { defineExtension, ErrorCode } from "../src/index.js"
import { cancelledIds, connectedPair, start } from "./helpers/pipe.js"

describe("timeouts", () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it("rejects a host call with timeout after CallOptions.timeoutMs and cancels it", async () => {
    const { host, ext, flush, fromExt } = connectedPair()
    host.onRequest("slow", () => new Promise(() => undefined))
    const call = ext.request("slow", {}, { timeoutMs: 1500 })
    const outcome = call.catch((error: unknown) => error)
    await vi.advanceTimersByTimeAsync(1499)
    await flush()
    expect(cancelledIds(fromExt)).toEqual([])
    await vi.advanceTimersByTimeAsync(1)
    await expect(outcome).resolves.toMatchObject({ code: ErrorCode.Timeout })
    expect(cancelledIds(fromExt)).toEqual([{ id: 1 }])
  })

  it("clears the timer when the answer arrives first", async () => {
    const { host, ext } = connectedPair()
    host.onRequest("fast", () => "done")
    await expect(ext.request("fast", {}, { timeoutMs: 1000 })).resolves.toBe(
      "done"
    )
    expect(vi.getTimerCount()).toBe(0)
  })

  it("aborts a hook handler's signal when the host cancels it at its timeout", async () => {
    let signal: AbortSignal | undefined
    const started = start(
      defineExtension({
        activate(codeg) {
          codeg.hooks.on("prompt.before", (_input, context) => {
            signal = context.signal
            return new Promise(() => undefined)
          })
        },
      })
    )
    await started.handshake()
    const run = started.host
      .request(
        "hook/run",
        {
          event: "prompt.before",
          payload: {
            agent: "claude_code",
            kind: "prompt",
            origin: { kind: "user" },
            text: "hi",
          },
        },
        { timeoutMs: 3000 }
      )
      .catch((error: unknown) => error)
    await started.flush()
    expect(signal?.aborted).toBe(false)
    await vi.advanceTimersByTimeAsync(3000)
    await expect(run).resolves.toMatchObject({ code: ErrorCode.Timeout })
    await started.flush()
    expect(signal?.aborted).toBe(true)
  })
})
