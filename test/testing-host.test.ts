import { describe, it } from "vitest"

describe("testing host", () => {
  it.todo("load runs the handshake and returns the initialize result")
  it.todo("runHook returns the hook's output")
  it.todo("emit waits for the event handlers")
  it.todo("invokeCommand, requestPanel and callTool reach their handlers")
  it.todo("records host calls with their params and outcome")
  it.todo("answers a mocked method with the mock's value or function result")
  it.todo("fails an unmocked method with unavailable")
  it.todo("denies a method whose capability was not granted")
  it.todo("fails a mutating call made inside a hook with invalid_state")
  it.todo("keeps storage and secrets in memory")
  it.todo(
    "assertCalled matches params deeply and fails with a readable message"
  )
  it.todo("tracks status bar items and nav badges including initial values")
  it.todo("migrateSettings drives a migrate-mode extension")
})
