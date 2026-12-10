import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { defineExtension, ErrorCode } from "../src/index.js"
import {
  cancelledIds,
  connectedPair,
  initParams,
  start,
} from "./helpers/pipe.js"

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

  it("fails host requests still waiting 5 s after activate started with invalid_state", async () => {
    let failure: unknown
    const started = start(
      defineExtension({
        async activate(codeg) {
          // Busy for 4 s first: the cutoff counts from activate's start.
          await new Promise<void>((resolve) => {
            setTimeout(resolve, 4000)
          })
          failure = await codeg.storage
            .get({ key: "k" })
            .catch((error: unknown) => error)
        },
      })
    )
    const answered = started.host.request("initialize", initParams())
    await vi.advanceTimersByTimeAsync(4000)
    expect(failure).toBeUndefined()
    await vi.advanceTimersByTimeAsync(1000)
    expect(failure).toMatchObject({ code: ErrorCode.InvalidState })
    await expect(answered).resolves.toEqual({
      handlers: {},
      hookScopedCalls: true,
    })
    expect(started.requests).toEqual([])
  })

  it("applies a queued host request's timeout while it waits for the handshake", async () => {
    let call: Promise<unknown> | undefined
    const started = start(
      defineExtension({
        activate(codeg) {
          call = codeg.storage
            .get({ key: "k" }, { timeoutMs: 1000 })
            .catch((error: unknown) => error)
          return new Promise<void>((resolve) => {
            setTimeout(resolve, 3000)
          })
        },
      })
    )
    const answered = started.host.request("initialize", initParams())
    await vi.advanceTimersByTimeAsync(1000)
    await expect(call).resolves.toMatchObject({ code: ErrorCode.Timeout })
    await vi.advanceTimersByTimeAsync(2000)
    await answered
    started.host.notify("initialized", undefined)
    await started.flush()
    // It gave up before it was sent: nothing reaches Codeg.
    expect(started.requests).toEqual([])
  })

  it("does not send a queued host request whose deadline passed before its timer ran", async () => {
    let call: Promise<unknown> | undefined
    const started = start(
      defineExtension({
        activate(codeg) {
          call = codeg.storage
            .set({ key: "k", value: 1 }, { timeoutMs: 1000 })
            .catch((error: unknown) => error)
        },
      })
    )
    await started.host.request("initialize", initParams())
    // The clock passes the deadline, but the queued call's timer has not
    // run yet when `initialized` arrives.
    vi.setSystemTime(Date.now() + 1500)
    started.host.notify("initialized", undefined)
    await started.flush()
    await expect(call).resolves.toMatchObject({ code: ErrorCode.Timeout })
    // It was never sent, so it cannot have changed anything in Codeg.
    expect(started.requests).toEqual([])
  })
})
