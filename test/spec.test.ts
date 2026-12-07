import { describe, it } from "vitest"

describe("spec helpers", () => {
  it.todo("state, bindState and item build the json-render references")
  it.todo("request builds a codeg.request action binding")
  it.todo("hostAction builds a binding for each Codeg action")
  it.todo("spec refuses a missing root or child key")
  it.todo("spec refuses a children cycle")
  it.todo(
    "statePatch refuses pointers through __proto__, constructor or prototype"
  )
  it.todo("createSpec builds the same spec as spec()")
})
