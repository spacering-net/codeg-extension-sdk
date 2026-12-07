import { describe, it } from "vitest"

describe("rpc: NDJSON framing", () => {
  it.todo("splits a byte stream into lines on \\n and drops a trailing \\r")
  it.todo("keeps a partial line until its line break arrives")
  it.todo("reports and skips a line longer than PROTOCOL.maxMessageBytes")
  it.todo("refuses to send a message larger than PROTOCOL.maxMessageBytes")
  it.todo("answers a line that is not JSON with parse_error and id null")
  it.todo("answers a request for an unknown method with method_not_found")
  it.todo("ignores a response to an id it is not waiting for")
  it.todo("accepts integer and string request ids")
})

describe("rpc: dispatch", () => {
  it.todo("keeps reading while a handler is still running")
  it.todo("answers concurrent requests in completion order with matching ids")
  it.todo("answers a handler's CodegError with its code, message and data")
  it.todo("answers any other thrown error as internal_error")
  it.todo("rejects every waiting request when the connection closes")
})
