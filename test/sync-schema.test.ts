import { describe, it } from "vitest"

describe("sync-schema", () => {
  it.todo("copies the schema files byte for byte from the given commit")
  it.todo("generates the same files twice from the same commit")
  it.todo("--check exits 1 when a generated file differs")
  it.todo("--check exits 1 when SOURCE.json names another commit")
  it.todo("refuses $defs with the same name and different schemas")
})
