import { describe, it } from "vitest"

describe("cancellation", () => {
  it.todo("aborts the handler's signal on $/cancelRequest for its id")
  it.todo("ignores $/cancelRequest for an id that already finished")
  it.todo("sends $/cancelRequest when the CallOptions signal aborts")
  it.todo("rejects the call with the signal's reason when it aborts")
  it.todo("rejects at once when the signal is already aborted")
  it.todo("ignores the late answer to a cancelled call")
})
