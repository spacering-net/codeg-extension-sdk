import { describe, it } from "vitest"

describe("handshake", () => {
  it.todo("answers initialize after activate resolves")
  it.todo(
    "reports the registered commands, panels, hooks, events and tools in handlers"
  )
  it.todo(
    "sends status bar and nav badge values set during activate with the initialize result"
  )
  it.todo("exposes the initialize params on the codeg object")
  it.todo("answers initialize with an error when activate throws")
  it.todo("does not report handlers registered after activate resolved")
  it.todo("does not call activate in migrate mode and answers settings/migrate")
  it.todo("rejects a migrated value that contains a secret setting")
  it.todo("runs deactivate on shutdown and exits on exit")
  it.todo("starts on its own only when CODEG_EXTENSION_ID is set")
})
