import { describe, it } from "vitest"

describe("timeouts", () => {
  it.todo(
    "rejects a host call with timeout after CallOptions.timeoutMs and cancels it"
  )
  it.todo("clears the timer when the answer arrives first")
  it.todo(
    "aborts a hook handler's signal when the host cancels it at its timeout"
  )
})
