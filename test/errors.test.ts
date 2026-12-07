import { describe, expect, it } from "vitest"

import { CodegError, ErrorCode, isCodegError } from "../src/index.js"

describe("CodegError", () => {
  it("keeps the code, message and data and names known codes", () => {
    const error = new CodegError(ErrorCode.InvalidState, "busy", { a: 1 })
    expect(error.code).toBe(-32007)
    expect(error.codeName).toBe("invalid_state")
    expect(error.toJSON()).toEqual({
      code: -32007,
      message: "busy",
      data: { a: 1 },
    })
  })

  it("names an unknown code `error` and leaves data out when absent", () => {
    const error = new CodegError(-1, "odd")
    expect(error.codeName).toBe("error")
    expect(error.toJSON()).toEqual({ code: -1, message: "odd" })
  })

  it("round-trips through the wire error object", () => {
    const error = CodegError.fromJSON({ code: -32002, message: "gone" })
    expect(isCodegError(error, ErrorCode.NotFound)).toBe(true)
    expect(isCodegError(new Error("x"))).toBe(false)
  })
})
