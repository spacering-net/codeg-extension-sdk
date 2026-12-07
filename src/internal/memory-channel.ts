import type { Message } from "../generated/types.js"
import type { MessageChannelLike } from "./rpc.js"

/**
 * One end of an in-memory pipe: what the testing host and the tests use in
 * place of stdio. Messages are copied through JSON (as on the wire) and
 * delivered in order, each on its own microtask, never synchronously.
 */
export interface MemoryChannel extends MessageChannelLike {
  /** Resolves once every message sent so far (both ways) was delivered. */
  flushed(): Promise<void>
}

/** Two connected ends. */
export function createMemoryPipe(): [MemoryChannel, MemoryChannel] {
  let queue: Promise<void> = Promise.resolve()
  let closed = false
  const receivers: [
    ((message: unknown) => void) | undefined,
    ((message: unknown) => void) | undefined,
  ] = [undefined, undefined]
  const closeListeners: [(() => void)[], (() => void)[]] = [[], []]

  const close = (): void => {
    if (closed) return
    closed = true
    queue = queue.then(() => {
      for (const listeners of closeListeners) {
        for (const listener of listeners.splice(0)) {
          try {
            listener()
          } catch {
            // Same as above.
          }
        }
      }
    })
  }

  const end = (self: 0 | 1): MemoryChannel => {
    const other = self === 0 ? 1 : 0
    return {
      send(message: Message): void {
        if (closed) return
        const copy: unknown = JSON.parse(JSON.stringify(message))
        queue = queue.then(() => {
          if (closed) return
          try {
            receivers[other]?.(copy)
          } catch {
            // A receiver that throws must not stop the deliveries after it.
          }
        })
      },
      onMessage(receiver: (message: unknown) => void): void {
        receivers[self] = receiver
      },
      onClose(listener: () => void): void {
        closeListeners[self].push(listener)
      },
      close,
      async flushed(): Promise<void> {
        // A delivery may send further messages; wait until the queue rests.
        let seen: Promise<void> | undefined
        while (seen !== queue) {
          seen = queue
          await seen
        }
      },
    }
  }
  return [end(0), end(1)]
}
