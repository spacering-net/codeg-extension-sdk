import type { CallOptions } from "../call-options.js"
import type { ExtError, Message, RequestId } from "../generated/types.js"
import { notImplemented } from "./not-implemented.js"

/**
 * The JSON-RPC 2.0 connection under both the process client (NDJSON over
 * stdio) and the frame bridge (MessagePort): request/response correlation,
 * `$/cancelRequest` in both directions, the 4 MB message limit, and a read
 * loop that never waits for a handler (answers and cancellations are never
 * stuck behind handler work).
 */

/** Handles an incoming request; the signal is aborted by `$/cancelRequest`. */
export type RequestHandler = (
  params: unknown,
  signal: AbortSignal
) => unknown | Promise<unknown>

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

/** One JSON-RPC 2.0 peer. */
export class JsonRpcConnection {
  constructor(channel: MessageChannelLike, options?: ConnectionOptions) {
    // NOT_IMPLEMENTED(SDK)
    throw notImplemented("SDK", channel, options)
  }

  /** Sends a request and waits for its answer; `options.signal` cancels it. */
  request(
    method: string,
    params: unknown,
    options?: CallOptions
  ): Promise<unknown> {
    // NOT_IMPLEMENTED(SDK)
    throw notImplemented("SDK", method, params, options)
  }

  /** Sends a notification. */
  notify(method: string, params: unknown): void {
    // NOT_IMPLEMENTED(SDK)
    throw notImplemented("SDK", method, params)
  }

  /** Handles a request method (one handler per method). */
  onRequest(method: string, handler: RequestHandler): void {
    // NOT_IMPLEMENTED(SDK)
    throw notImplemented("SDK", method, handler)
  }

  /** Handles a notification method (one handler per method). */
  onNotification(method: string, handler: NotificationHandler): void {
    // NOT_IMPLEMENTED(SDK)
    throw notImplemented("SDK", method, handler)
  }

  /** Answers every request still waiting with `error` and closes the channel. */
  close(error?: ExtError): void {
    // NOT_IMPLEMENTED(SDK)
    throw notImplemented("SDK", error)
  }
}

/**
 * Splits a byte stream into lines (NDJSON): `\n` ends a line, a `\r` before
 * it is dropped, a line longer than `maxBytes` is reported and skipped.
 */
export class LineDecoder {
  constructor(maxBytes: number) {
    // NOT_IMPLEMENTED(SDK)
    throw notImplemented("SDK", maxBytes)
  }

  /** Feeds a chunk; returns the complete lines it finished. */
  push(chunk: Uint8Array | string): string[] {
    // NOT_IMPLEMENTED(SDK)
    throw notImplemented("SDK", chunk)
  }

  /** The rest at end of stream, if any. */
  finish(): string | undefined {
    // NOT_IMPLEMENTED(SDK)
    throw notImplemented("SDK")
  }
}

/** Encodes one message as an NDJSON line (without the line break). */
export function encodeLine(message: Message): string {
  // NOT_IMPLEMENTED(SDK)
  throw notImplemented("SDK", message)
}

/** The next request id of a connection. */
export type NextRequestId = () => RequestId
