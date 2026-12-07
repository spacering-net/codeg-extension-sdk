import type { LineTransport } from "../../src/extension.js"

/** A line transport fed by the test: what the "host" writes and reads. */
export interface FakeLines {
  transport: LineTransport
  /** Delivers a line to the extension. */
  feed(line: string): void
  /** Ends the input (stdin closes). */
  end(): void
  /** Lines the extension wrote, in order. */
  written: string[]
  /** Waits until a written line satisfies `match`; returns it. */
  waitFor(match: (line: string) => boolean): Promise<string>
}

export function fakeLines(): FakeLines {
  const queue: string[] = []
  const written: string[] = []
  let wake: (() => void) | undefined
  let ended = false
  const watchers: {
    match: (line: string) => boolean
    resolve: (line: string) => void
  }[] = []

  async function* lines(): AsyncGenerator<string> {
    for (;;) {
      const next = queue.shift()
      if (next !== undefined) {
        yield next
        continue
      }
      if (ended) return
      await new Promise<void>((resolve) => {
        wake = resolve
      })
    }
  }

  const poke = (): void => {
    const resume = wake
    wake = undefined
    resume?.()
  }

  return {
    transport: {
      lines: lines(),
      write(line: string): void {
        written.push(line)
        for (const watcher of [...watchers]) {
          if (watcher.match(line)) {
            watchers.splice(watchers.indexOf(watcher), 1)
            watcher.resolve(line)
          }
        }
      },
      close(): void {
        ended = true
        poke()
      },
    },
    feed(line: string): void {
      queue.push(line)
      poke()
    },
    end(): void {
      ended = true
      poke()
    },
    written,
    waitFor(match: (line: string) => boolean): Promise<string> {
      const found = written.find(match)
      if (found !== undefined) return Promise.resolve(found)
      return new Promise<string>((resolve) => {
        watchers.push({ match, resolve })
      })
    },
  }
}
