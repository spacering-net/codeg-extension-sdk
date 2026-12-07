import { describe, expect, it } from "vitest"

import { CodegError, ErrorCode } from "../src/index.js"
import { cancelledIds, connectedPair, settle } from "./helpers/pipe.js"

describe("cancellation", () => {
  it("aborts the handler's signal on $/cancelRequest for its id", async () => {
    const { host, ext, flush } = connectedPair()
    let seen: AbortSignal | undefined
    ext.onRequest("work", (_params, signal) => {
      seen = signal
      return new Promise((_resolve, reject) => {
        signal.addEventListener("abort", () => reject(signal.reason))
      })
    })
    const controller = new AbortController()
    const call = host.request("work", {}, { signal: controller.signal })
    await flush()
    expect(seen?.aborted).toBe(false)
    controller.abort()
    await expect(call).rejects.toBeDefined()
    await flush()
    expect(seen?.aborted).toBe(true)
  })

  it("ignores $/cancelRequest for an id that already finished", async () => {
    const { host, ext, flush, protocolErrors } = connectedPair()
    let calls = 0
    ext.onRequest("quick", () => ++calls)
    await expect(host.request("quick", {})).resolves.toBe(1)
    // The first request had id 1; cancelling it now changes nothing.
    host.notify("$/cancelRequest", { id: 1 })
    host.notify("$/cancelRequest", { id: "never-sent" })
    await flush()
    await expect(host.request("quick", {})).resolves.toBe(2)
    expect(protocolErrors).toEqual([])
  })

  it("sends $/cancelRequest when the CallOptions signal aborts", async () => {
    const { host, ext, flush, fromExt } = connectedPair()
    host.onRequest("slow", () => new Promise(() => undefined))
    const controller = new AbortController()
    const call = ext.request("slow", {}, { signal: controller.signal })
    await flush()
    expect(cancelledIds(fromExt)).toEqual([])
    controller.abort()
    await call.catch(() => undefined)
    expect(cancelledIds(fromExt)).toEqual([{ id: 1 }])
  })

  it("rejects the call with the signal's reason when it aborts", async () => {
    const { host, ext, flush } = connectedPair()
    host.onRequest("slow", () => new Promise(() => undefined))
    const controller = new AbortController()
    const call = ext.request("slow", {}, { signal: controller.signal })
    await flush()
    const reason = new Error("user gave up")
    controller.abort(reason)
    await expect(call).rejects.toBe(reason)
  })

  it("rejects at once when the signal is already aborted", async () => {
    const { host, ext, flush } = connectedPair()
    let reached = false
    host.onRequest("slow", () => {
      reached = true
      return {}
    })
    const reason = new CodegError(ErrorCode.Timeout, "too late")
    await expect(
      ext.request("slow", {}, { signal: AbortSignal.abort(reason) })
    ).rejects.toBe(reason)
    await flush()
    expect(reached).toBe(false)
  })

  it("ignores the late answer to a cancelled call", async () => {
    const { host, ext, flush, protocolErrors } = connectedPair()
    let answer: (value: unknown) => void = () => undefined
    host.onRequest(
      "slow",
      () =>
        new Promise((resolve) => {
          answer = resolve
        })
    )
    const controller = new AbortController()
    const call = ext.request("slow", {}, { signal: controller.signal })
    await flush()
    controller.abort()
    await expect(call).rejects.toBeDefined()
    // The host answers anyway, after the cancellation.
    answer({ late: true })
    await flush()
    await settle()
    expect(protocolErrors).toEqual([])
    // The next call gets its own answer, not the late one.
    host.onRequest("next", () => "fresh")
    await expect(ext.request("next", {})).resolves.toBe("fresh")
  })
})
