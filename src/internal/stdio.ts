import { CodegError, ErrorCode } from "../errors.js"
import type { LineTransport } from "../extension.js"
import { PROTOCOL } from "../generated/meta.js"
import type { Message } from "../generated/types.js"
import {
  encodeLine,
  LineDecoder,
  UnparsableMessage,
  utf8Length,
  type MessageChannelLike,
} from "./rpc.js"

/**
 * The process side's transports: NDJSON lines over a {@link LineTransport},
 * and the default transport over the process's stdin and stdout.
 *
 * Process side only (uses `process`, only when called).
 */

/** Options of {@link lineChannel}. */
export interface LineChannelOptions {
  /** Called for lines that cannot be read (too large). */
  onProtocolError?: (error: unknown) => void
}

/**
 * A message channel over a line transport: each line is parsed as JSON (a
 * line that is not JSON reaches the connection as {@link UnparsableMessage},
 * which answers it with `parse_error`); each message is written as one line.
 */
export function lineChannel(
  transport: LineTransport,
  options?: LineChannelOptions
): MessageChannelLike {
  const onProtocolError = options?.onProtocolError ?? (() => undefined)
  const closeListeners: (() => void)[] = []
  let closed = false

  const markClosed = (): void => {
    if (closed) return
    closed = true
    for (const listener of closeListeners.splice(0)) listener()
  }

  const pump = async (receiver: (message: unknown) => void): Promise<void> => {
    try {
      for await (const line of transport.lines) {
        if (closed) break
        if (line.trim() === "") continue
        if (
          line.length * 3 > PROTOCOL.maxMessageBytes &&
          utf8Length(line) > PROTOCOL.maxMessageBytes
        ) {
          onProtocolError(
            new CodegError(
              ErrorCode.InvalidRequest,
              `skipped a protocol line over the ${PROTOCOL.maxMessageBytes}-byte limit`
            )
          )
          continue
        }
        let value: unknown
        try {
          value = JSON.parse(line)
        } catch (error) {
          value = new UnparsableMessage(
            error instanceof Error ? error.message : String(error)
          )
        }
        receiver(value)
      }
    } catch (error) {
      onProtocolError(error)
    }
    markClosed()
  }

  return {
    send(message: Message): void | Promise<void> {
      if (closed) {
        throw new CodegError(ErrorCode.Unavailable, "the transport is closed")
      }
      return transport.write(encodeLine(message))
    },
    onMessage(receiver: (message: unknown) => void): void {
      // Start reading after the connection finished registering.
      void Promise.resolve().then(() => pump(receiver))
    },
    onClose(listener: () => void): void {
      if (closed) listener()
      else closeListeners.push(listener)
    },
    close(): void {
      if (closed) return
      try {
        transport.close()
      } finally {
        markClosed()
      }
    },
  }
}

/** The transport over the process's stdin (lines in) and stdout (lines out). */
export function stdioTransport(
  onProtocolError?: (error: unknown) => void
): LineTransport {
  const stdin = process.stdin
  const stdout = process.stdout
  const decoder = new LineDecoder(PROTOCOL.maxMessageBytes, (size) => {
    onProtocolError?.(
      new CodegError(
        ErrorCode.InvalidRequest,
        `skipped a protocol line of ${size}+ bytes, over the ${PROTOCOL.maxMessageBytes}-byte limit`
      )
    )
  })
  async function* lines(): AsyncGenerator<string> {
    for await (const chunk of stdin as AsyncIterable<Uint8Array | string>) {
      yield* decoder.push(chunk)
    }
    const rest = decoder.finish()
    if (rest !== undefined) yield rest
  }
  return {
    lines: lines(),
    write(line: string): Promise<void> {
      return new Promise<void>((resolve, reject) => {
        stdout.write(`${line}\n`, (error) => {
          if (error) reject(error)
          else resolve()
        })
      })
    },
    close(): void {
      stdin.pause()
      stdin.unref?.()
    },
  }
}
