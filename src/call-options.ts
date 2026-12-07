/** Options for one call to Codeg. */
export interface CallOptions {
  /**
   * Gives up on the call: the SDK sends `$/cancelRequest` and the promise
   * rejects with the signal's reason.
   */
  signal?: AbortSignal
  /**
   * Gives up after this many milliseconds, the same way. Codeg applies its
   * own limits as well.
   */
  timeoutMs?: number
}
