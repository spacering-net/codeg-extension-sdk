import type { ExtError } from "./generated/types.js"

/**
 * The error codes of the host API and the process protocol: JSON-RPC's
 * standard codes plus Codeg's own (`-32001` to `-32007`). Any other code is a
 * plain failure.
 */
export const ErrorCode = {
  ParseError: -32700,
  InvalidRequest: -32600,
  MethodNotFound: -32601,
  InvalidParams: -32602,
  InternalError: -32603,
  CapabilityDenied: -32001,
  NotFound: -32002,
  Conflict: -32003,
  Unavailable: -32004,
  Timeout: -32005,
  RateLimited: -32006,
  InvalidState: -32007,
} as const

/** One of the known error codes. */
export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode]

/** The wire name of each known error code (`capability_denied`, …). */
export const ERROR_CODE_NAMES: Readonly<Record<ErrorCode, string>> = {
  [-32700]: "parse_error",
  [-32600]: "invalid_request",
  [-32601]: "method_not_found",
  [-32602]: "invalid_params",
  [-32603]: "internal_error",
  [-32001]: "capability_denied",
  [-32002]: "not_found",
  [-32003]: "conflict",
  [-32004]: "unavailable",
  [-32005]: "timeout",
  [-32006]: "rate_limited",
  [-32007]: "invalid_state",
}

/** The `data` key Codeg (and this SDK) use to mark "not implemented yet". */
export const NOT_IMPLEMENTED_DATA_KEY = "notImplemented"

/**
 * An error from Codeg (a failed host API call), or one an extension handler
 * throws to answer a request with a specific code.
 *
 * Any other error a handler throws is answered as `internal_error` with its
 * message.
 */
export class CodegError extends Error {
  /** The JSON-RPC error code: one of {@link ErrorCode}, or any other number. */
  readonly code: number
  /** Extra detail sent with the error. */
  readonly data: unknown

  constructor(code: number, message: string, data?: unknown) {
    super(message)
    this.name = "CodegError"
    this.code = code
    this.data = data
  }

  /** The wire name of the code (`invalid_state`), or `error` for an unknown code. */
  get codeName(): string {
    return (
      (ERROR_CODE_NAMES as Readonly<Record<number, string>>)[this.code] ??
      "error"
    )
  }

  /** Whether this error has the given code. */
  is(code: number): boolean {
    return this.code === code
  }

  /** The JSON-RPC error object for this error. */
  toJSON(): ExtError {
    return this.data === undefined
      ? { code: this.code, message: this.message }
      : { code: this.code, message: this.message, data: this.data }
  }

  /** Builds an error from a JSON-RPC error object. */
  static fromJSON(error: ExtError): CodegError {
    return new CodegError(error.code, error.message, error.data)
  }
}

/** Whether `error` is a {@link CodegError}, optionally with the given code. */
export function isCodegError(
  error: unknown,
  code?: number
): error is CodegError {
  return (
    error instanceof CodegError && (code === undefined || error.code === code)
  )
}
