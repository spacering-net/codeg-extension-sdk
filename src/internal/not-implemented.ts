import { CodegError, ErrorCode, NOT_IMPLEMENTED_DATA_KEY } from "../errors.js"

/**
 * The error a skeleton function throws until its stream implements it, the
 * same shape as the Rust contract's `ExtError::not_implemented`. Grep for
 * `NOT_IMPLEMENTED(<stream>)`.
 *
 * The extra arguments are ignored; skeleton bodies pass their parameters so
 * that `noUnusedParameters` holds until the real body uses them.
 */
export function notImplemented(
  stream: string,
  ..._unused: unknown[]
): CodegError {
  return new CodegError(
    ErrorCode.Unavailable,
    `not implemented yet (${stream})`,
    { [NOT_IMPLEMENTED_DATA_KEY]: stream }
  )
}
