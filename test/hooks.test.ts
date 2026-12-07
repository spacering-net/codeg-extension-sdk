import { describe, it } from "vitest"

describe("hooks: registration", () => {
  it.todo("registers one handler per hook and replaces it on a second on()")
  it.todo("stops reporting a hook once its registration is disposed")
  it.todo("refuses a hook name Codeg does not know")
})

describe("hooks: results", () => {
  it.todo("answers null when the handler returns nothing")
  it.todo("passes session.open.before env, mcp, instructions and deny through")
  it.todo(
    "passes prompt.before replace, removeAttachments, append and deny through"
  )
  it.todo("passes permission.request decision and reason through")
  it.todo("passes hostTool.before deny through")
  it.todo("drops fields the hook does not take and logs them")
  it.todo(
    "answers an error when the handler returns something that is not an object"
  )
  it.todo("answers an error when the handler throws")
})

describe("hooks: re-entrancy", () => {
  it.todo(
    "fails a mutating host call made while a hook runs with invalid_state"
  )
  it.todo(
    "allows read-only calls, log, notify, storage, settings and secrets while a hook runs"
  )
})
