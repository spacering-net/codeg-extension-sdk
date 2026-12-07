import { describe, it } from "vitest"

describe("frame bridge", () => {
  it.todo("reads the bootstrap credential from the injected script element")
  it.todo(
    "posts the hello with the credential and one MessagePort to the parent"
  )
  it.todo("resolves connect on frame/ready with the panel and allowed methods")
  it.todo("rejects connect when frame/ready does not arrive in time")
  it.todo("request sends frame/request and resolves with the process's result")
  it.todo("call refuses a method missing from the ready methods")
  it.todo("updates the context and calls listeners on frame/context")
  it.todo("fails calls after frame/revoked")
  it.todo("clamps requestResize to FRAME.maxHeight")
  it.todo("applyTheme sets the CSS variables and the dark class")
})
