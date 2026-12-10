import type { CallOptions } from "../call-options.js"
import { CodegError, ErrorCode } from "../errors.js"
import { PROTOCOL } from "../generated/meta.js"
import type {
  ExtError,
  Message,
  Request,
  RequestId,
} from "../generated/types.js"

/**
 * The JSON-RPC 2.0 connection under both the process client (NDJSON over
 * stdio) and the frame bridge (MessagePort): request/response correlation,
 * `$/cancelRequest` in both directions, the 4 MB message limit, and a read
 * loop that never waits for a handler (answers and cancellations are never
 * stuck behind handler work).
 *
 * Runs in the browser too: nothing here imports a Node module.
 */

/** Handles an incoming request; the signal is aborted by `$/cancelRequest`. */
export type RequestHandler = (
  params: unknown,
  signal: AbortSignal,
  request: IncomingRequest
) => unknown | Promise<unknown>

/** The envelope of an incoming request, besides its method and params. */
export interface IncomingRequest {
  readonly id: RequestId
  /**
   * The `hook/run` the sender made this request on behalf of (the
   * envelope's `hookRun`, API 1.4); only a process sets it.
   */
  readonly hookRun?: RequestId
}

/** Handles an incoming notification. */
export type NotificationHandler = (params: unknown) => void | Promise<void>

/** Where a connection's messages go and come from. */
export interface MessageChannelLike {
  /** Sends one message (already a JSON value). */
  send(message: Message): void | Promise<void>
  /** Registers the receiver; called once by the connection. */
  onMessage(receiver: (message: unknown) => void): void
  /** Called when the other side goes away. */
  onClose(listener: () => void): void
  close(): void
}

/** Options of {@link JsonRpcConnection}. */
export interface ConnectionOptions {
  /** Largest JSON text of one message (defaults to the protocol's 4 MB). */
  maxMessageBytes?: number
  /** Called for errors that cannot be answered (bad lines, late answers). */
  onProtocolError?: (error: unknown) => void
}

/** How many cancelled request ids a connection remembers (for late answers). */
const MAX_REMEMBERED_CANCELS = 1024

/** The method name of the cancellation notification, sent both ways. */
export const CANCEL_REQUEST = "$/cancelRequest"

/**
 * What a line channel hands the connection for a line that is not JSON: the
 * connection answers it with `parse_error` and `id: null`.
 */
export class UnparsableMessage {
  constructor(readonly reason: string) {}
}

interface PendingRequest {
  readonly method: string
  resolve(value: unknown): void
  reject(error: unknown): void
  /** Removes the abort listener and the timer. */
  cleanup(): void
}

/** Map key of a request id: `1` and `"1"` are different ids. */
function idKey(id: RequestId): string {
  return typeof id === "number" ? `n:${id}` : `s:${id}`
}

function isRequestId(value: unknown): value is RequestId {
  return (
    typeof value === "string" ||
    (typeof value === "number" && Number.isSafeInteger(value))
  )
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
}

/** The reason an aborted signal carries, or an `AbortError` without one. */
export function abortReason(signal: AbortSignal): unknown {
  if (signal.reason !== undefined) return signal.reason
  const error = new Error("the call was aborted")
  error.name = "AbortError"
  return error
}

/** Turns anything a handler threw into the error object of a response. */
export function toExtError(error: unknown): ExtError {
  if (error instanceof CodegError) return error.toJSON()
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : "the handler failed"
  return { code: ErrorCode.InternalError, message: message || "internal error" }
}

/** One JSON-RPC 2.0 peer. */
export class JsonRpcConnection {
  private readonly channel: MessageChannelLike
  private readonly maxMessageBytes: number
  private readonly onProtocolError: (error: unknown) => void
  private nextId = 1
  private readonly pending = new Map<string, PendingRequest>()
  /** Ids this side cancelled, whose late answers are dropped silently. */
  private readonly cancelled = new Set<string>()
  /** Incoming requests still being handled, by id. */
  private readonly incoming = new Map<string, AbortController>()
  private readonly requestHandlers = new Map<string, RequestHandler>()
  private readonly notificationHandlers = new Map<string, NotificationHandler>()
  private readonly closeListeners: (() => void)[] = []
  private closedWith: ExtError | undefined

  constructor(channel: MessageChannelLike, options?: ConnectionOptions) {
    this.channel = channel
    this.maxMessageBytes = options?.maxMessageBytes ?? PROTOCOL.maxMessageBytes
    this.onProtocolError = options?.onProtocolError ?? (() => undefined)
    channel.onMessage((message) => this.receive(message))
    channel.onClose(() =>
      this.close({
        code: ErrorCode.Unavailable,
        message: "the connection closed",
      })
    )
  }

  /** Whether the connection was closed. */
  get closed(): boolean {
    return this.closedWith !== undefined
  }

  /**
   * Sends a request and waits for its answer; `options.signal` cancels it.
   * `hookRun` tags it with the `hook/run` it is made on behalf of.
   */
  request(
    method: string,
    params: unknown,
    options?: CallOptions,
    hookRun?: RequestId
  ): Promise<unknown> {
    const signal = options?.signal
    if (signal?.aborted) return Promise.reject(abortReason(signal))
    if (this.closedWith !== undefined) {
      return Promise.reject(CodegError.fromJSON(this.closedWith))
    }
    const id = this.nextId++
    const key = idKey(id)
    return new Promise<unknown>((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout> | undefined
      const giveUp = (error: unknown): void => {
        if (!this.pending.has(key)) return
        this.pending.delete(key)
        entry.cleanup()
        this.cancelled.add(key)
        if (this.cancelled.size > MAX_REMEMBERED_CANCELS) {
          // Forget the oldest: its late answer, if any, is only reported.
          const oldest = this.cancelled.values().next().value
          if (oldest !== undefined) this.cancelled.delete(oldest)
        }
        try {
          this.notify(CANCEL_REQUEST, { id })
        } catch (cancelError) {
          this.onProtocolError(cancelError)
        }
        reject(error)
      }
      const onAbort = (): void => {
        if (signal !== undefined) giveUp(abortReason(signal))
      }
      const entry: PendingRequest = {
        method,
        resolve,
        reject,
        cleanup: () => {
          if (timer !== undefined) clearTimeout(timer)
          signal?.removeEventListener("abort", onAbort)
        },
      }
      this.pending.set(key, entry)
      const message: Request = { jsonrpc: "2.0", id, method }
      if (params !== undefined) message.params = params
      if (hookRun !== undefined) message.hookRun = hookRun
      // Listen before writing: an answer or an abort can come at any time.
      signal?.addEventListener("abort", onAbort, { once: true })
      const timeoutMs = options?.timeoutMs
      if (timeoutMs !== undefined) {
        timer = setTimeout(() => {
          giveUp(
            new CodegError(
              ErrorCode.Timeout,
              `\`${method}\` got no answer within ${timeoutMs} ms`
            )
          )
        }, timeoutMs)
      }
      // A write that fails (now or later) fails the request: no answer
      // can come for a request that never went out.
      const failed = (error: unknown): void => {
        if (this.pending.get(key) === entry) {
          this.pending.delete(key)
          entry.cleanup()
          reject(error)
        }
      }
      try {
        this.write(message, failed)
      } catch (error) {
        failed(error)
      }
    })
  }

  /** Sends a notification. */
  notify(method: string, params: unknown): void {
    if (this.closedWith !== undefined) {
      throw CodegError.fromJSON(this.closedWith)
    }
    this.write(
      params === undefined
        ? { jsonrpc: "2.0", method }
        : { jsonrpc: "2.0", method, params }
    )
  }

  /** Handles a request method (one handler per method). */
  onRequest(method: string, handler: RequestHandler): void {
    this.requestHandlers.set(method, handler)
  }

  /** Handles a notification method (one handler per method). */
  onNotification(method: string, handler: NotificationHandler): void {
    this.notificationHandlers.set(method, handler)
  }

  /** Called once when the connection closes (either side). */
  onClose(listener: () => void): void {
    if (this.closedWith !== undefined) listener()
    else this.closeListeners.push(listener)
  }

  /** Answers every request still waiting with `error` and closes the channel. */
  close(error?: ExtError): void {
    if (this.closedWith !== undefined) return
    const reason: ExtError = error ?? {
      code: ErrorCode.Unavailable,
      message: "the connection closed",
    }
    this.closedWith = reason
    const pending = [...this.pending.values()]
    this.pending.clear()
    for (const entry of pending) {
      entry.cleanup()
      entry.reject(CodegError.fromJSON(reason))
    }
    for (const controller of this.incoming.values()) {
      controller.abort(CodegError.fromJSON(reason))
    }
    this.incoming.clear()
    try {
      this.channel.close()
    } catch (closeError) {
      this.onProtocolError(closeError)
    }
    for (const listener of this.closeListeners.splice(0)) {
      try {
        listener()
      } catch (listenerError) {
        this.onProtocolError(listenerError)
      }
    }
  }

  // -------------------------------------------------------------------------

  /**
   * Checks the size and hands the message to the channel. A channel that
   * fails the write later is reported, and told to `onFailure` when given.
   */
  private write(message: Message, onFailure?: (error: unknown) => void): void {
    checkMessageSize(message, this.maxMessageBytes)
    const sent = this.channel.send(message)
    Promise.resolve(sent).catch((error: unknown) => {
      this.onProtocolError(error)
      onFailure?.(error)
    })
  }

  private receive(raw: unknown): void {
    if (this.closedWith !== undefined) return
    if (raw instanceof UnparsableMessage) {
      this.respondError(null, {
        code: ErrorCode.ParseError,
        message: `not JSON: ${raw.reason}`,
      })
      return
    }
    if (!isObject(raw)) {
      this.respondError(null, {
        code: ErrorCode.InvalidRequest,
        message: "a message must be a JSON object",
      })
      return
    }
    if ("method" in raw) {
      this.receiveCall(raw)
    } else if ("result" in raw || "error" in raw) {
      this.receiveResponse(raw)
    } else {
      this.respondError(null, {
        code: ErrorCode.InvalidRequest,
        message: "a message needs `method`, `result` or `error`",
      })
    }
  }

  private receiveCall(raw: Record<string, unknown>): void {
    const hasId = "id" in raw && raw.id !== null && raw.id !== undefined
    const readableId = hasId && isRequestId(raw.id) ? raw.id : null
    if (raw.jsonrpc !== PROTOCOL.jsonrpc) {
      this.invalid(hasId, readableId, '`jsonrpc` must be "2.0"')
      return
    }
    if (typeof raw.method !== "string") {
      this.invalid(hasId, readableId, "`method` must be a string")
      return
    }
    if (!hasId) {
      if ("id" in raw && raw.id === null) {
        this.respondError(null, {
          code: ErrorCode.InvalidRequest,
          message: "a request's `id` must not be null",
        })
        return
      }
      this.receiveNotification(raw.method, raw.params)
      return
    }
    if (readableId === null) {
      this.respondError(null, {
        code: ErrorCode.InvalidRequest,
        message: "`id` must be an integer or a string",
      })
      return
    }
    const hookRun = isRequestId(raw.hookRun) ? raw.hookRun : undefined
    void this.receiveRequest(readableId, raw.method, raw.params, hookRun)
  }

  /** A malformed call: answered when it has a request id, reported otherwise. */
  private invalid(hasId: boolean, id: RequestId | null, message: string): void {
    if (hasId) {
      this.respondError(id, { code: ErrorCode.InvalidRequest, message })
    } else {
      this.onProtocolError(new CodegError(ErrorCode.InvalidRequest, message))
    }
  }

  private receiveNotification(method: string, params: unknown): void {
    if (method === CANCEL_REQUEST) {
      const id = isObject(params) ? params.id : undefined
      if (isRequestId(id)) {
        // An id that already finished (or never existed) is ignored.
        this.incoming
          .get(idKey(id))
          ?.abort(
            new CodegError(ErrorCode.Timeout, "the request was cancelled")
          )
      }
      return
    }
    const handler = this.notificationHandlers.get(method)
    if (handler === undefined) return
    try {
      const done = handler(params)
      Promise.resolve(done).catch((error: unknown) =>
        this.onProtocolError(error)
      )
    } catch (error) {
      this.onProtocolError(error)
    }
  }

  private async receiveRequest(
    id: RequestId,
    method: string,
    params: unknown,
    hookRun: RequestId | undefined
  ): Promise<void> {
    const key = idKey(id)
    if (this.incoming.has(key)) {
      this.respondError(id, {
        code: ErrorCode.InvalidRequest,
        message: `request id ${JSON.stringify(id)} is already in use`,
      })
      return
    }
    const handler = this.requestHandlers.get(method)
    if (handler === undefined) {
      this.respondError(id, {
        code: ErrorCode.MethodNotFound,
        message: `unknown method \`${method}\``,
      })
      return
    }
    const controller = new AbortController()
    this.incoming.set(key, controller)
    let outcome: { ok: true; result: unknown } | { ok: false; error: ExtError }
    try {
      const result = await handler(
        params,
        controller.signal,
        hookRun === undefined ? { id } : { id, hookRun }
      )
      outcome = { ok: true, result: result === undefined ? null : result }
    } catch (error) {
      outcome = { ok: false, error: toExtError(error) }
    }
    if (this.incoming.get(key) !== controller) return // closed meanwhile
    this.incoming.delete(key)
    if (outcome.ok) {
      try {
        this.write({ jsonrpc: "2.0", id, result: outcome.result })
      } catch (error) {
        this.respondError(id, toExtError(error))
      }
    } else {
      this.respondError(id, outcome.error)
    }
  }

  private receiveResponse(raw: Record<string, unknown>): void {
    const id = raw.id
    if (!isRequestId(id)) {
      this.onProtocolError(
        new CodegError(
          ErrorCode.InvalidRequest,
          `a response without a usable id: ${safeStringify(raw.error ?? raw.result)}`
        )
      )
      return
    }
    const key = idKey(id)
    const entry = this.pending.get(key)
    if (entry === undefined) {
      if (!this.cancelled.delete(key)) {
        this.onProtocolError(
          new CodegError(
            ErrorCode.InvalidRequest,
            `a response to id ${JSON.stringify(id)}, which is not waiting`
          )
        )
      }
      return
    }
    this.pending.delete(key)
    entry.cleanup()
    if ("error" in raw && raw.error !== undefined) {
      entry.reject(CodegError.fromJSON(readError(raw.error)))
    } else {
      entry.resolve(raw.result === undefined ? null : raw.result)
    }
  }

  private respondError(id: RequestId | null, error: ExtError): void {
    if (this.closedWith !== undefined) return
    try {
      this.write({ jsonrpc: "2.0", id, error })
    } catch (writeError) {
      this.onProtocolError(writeError)
    }
  }
}

function readError(value: unknown): ExtError {
  if (isObject(value) && typeof value.code === "number") {
    const message = typeof value.message === "string" ? value.message : ""
    return "data" in value && value.data !== undefined
      ? { code: value.code, message, data: value.data }
      : { code: value.code, message }
  }
  return {
    code: ErrorCode.InternalError,
    message: `malformed error object: ${safeStringify(value)}`,
  }
}

function safeStringify(value: unknown): string {
  try {
    return JSON.stringify(value) ?? String(value)
  } catch {
    return String(value)
  }
}

/** The number of bytes `text` takes as UTF-8. */
export function utf8Length(text: string): number {
  let bytes = 0
  for (let i = 0; i < text.length; i++) {
    const unit = text.charCodeAt(i)
    if (unit < 0x80) bytes += 1
    else if (unit < 0x800) bytes += 2
    else if (unit >= 0xd800 && unit <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1)
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4
        i++
      } else {
        bytes += 3
      }
    } else bytes += 3
  }
  return bytes
}

/** Serializes a message, refusing one over `maxBytes`. */
function serialize(message: Message, maxBytes: number): string {
  let text: string | undefined
  try {
    text = JSON.stringify(message)
  } catch (error) {
    throw new CodegError(
      ErrorCode.InternalError,
      `a protocol message could not be serialized: ${
        error instanceof Error ? error.message : String(error)
      }`
    )
  }
  if (text === undefined) {
    throw new CodegError(
      ErrorCode.InternalError,
      "a protocol message could not be serialized"
    )
  }
  // Each UTF-16 unit takes at most 3 bytes: short texts need no counting.
  if (text.length * 3 > maxBytes) {
    const size = utf8Length(text)
    if (size > maxBytes) {
      throw new CodegError(
        ErrorCode.InvalidRequest,
        `a protocol message of ${size} bytes exceeds the ${maxBytes}-byte limit`,
        { size, limit: maxBytes }
      )
    }
  }
  return text
}

function checkMessageSize(message: Message, maxBytes: number): void {
  serialize(message, maxBytes)
}

/**
 * Splits a byte stream into lines (NDJSON): `\n` ends a line, a `\r` before
 * it is dropped, a line longer than `maxBytes` is reported and skipped.
 * Blank lines are skipped.
 */
export class LineDecoder {
  private readonly maxBytes: number
  private readonly onTooLarge: (size: number) => void
  private parts: Uint8Array[] = []
  private buffered = 0
  /** Whether the rest of an oversized line is being skipped. */
  private skipping = false
  private readonly encoder = new TextEncoder()
  private readonly decoder = new TextDecoder()

  /**
   * `onTooLarge` is called once per oversized line, with the bytes seen
   * before giving up on it.
   */
  constructor(maxBytes: number, onTooLarge?: (size: number) => void) {
    this.maxBytes = maxBytes
    this.onTooLarge = onTooLarge ?? (() => undefined)
  }

  /** Feeds a chunk; returns the complete lines it finished. */
  push(chunk: Uint8Array | string): string[] {
    const bytes = typeof chunk === "string" ? this.encoder.encode(chunk) : chunk
    const lines: string[] = []
    let start = 0
    while (start < bytes.length) {
      const newline = bytes.indexOf(10, start)
      const complete = newline !== -1
      const end = complete ? newline : bytes.length
      const part = bytes.subarray(start, end)
      start = complete ? newline + 1 : bytes.length

      if (this.skipping) {
        if (complete) this.skipping = false
        continue
      }
      // Allow one byte more for a `\r` before the line break.
      if (this.buffered + part.length > this.maxBytes + 1) {
        const seen = this.buffered + part.length
        this.parts = []
        this.buffered = 0
        this.onTooLarge(seen)
        if (!complete) this.skipping = true
        continue
      }
      if (part.length > 0) {
        this.parts.push(new Uint8Array(part))
        this.buffered += part.length
      }
      if (complete) {
        const line = this.takeLine()
        if (line !== undefined) lines.push(line)
      }
    }
    return lines
  }

  /** The rest at end of stream, if any. */
  finish(): string | undefined {
    if (this.skipping) {
      this.skipping = false
      return undefined
    }
    return this.takeLine()
  }

  private takeLine(): string | undefined {
    const parts = this.parts
    const total = this.buffered
    this.parts = []
    this.buffered = 0
    let line = new Uint8Array(total)
    let offset = 0
    for (const part of parts) {
      line.set(part, offset)
      offset += part.length
    }
    if (line.length > 0 && line[line.length - 1] === 13) {
      line = line.subarray(0, line.length - 1)
    }
    if (line.length > this.maxBytes) {
      this.onTooLarge(line.length)
      return undefined
    }
    const text = this.decoder.decode(line)
    return text.trim() === "" ? undefined : text
  }
}

/**
 * Encodes one message as an NDJSON line (without the line break). Throws a
 * {@link CodegError} (`invalid_request`) when it is over
 * `PROTOCOL.maxMessageBytes`.
 */
export function encodeLine(message: Message): string {
  return serialize(message, PROTOCOL.maxMessageBytes)
}

/** The next request id of a connection. */
export type NextRequestId = () => RequestId
