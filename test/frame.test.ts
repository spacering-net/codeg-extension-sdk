import { afterEach, describe, expect, it, vi } from "vitest"

import {
  applyTheme,
  connect,
  ErrorCode,
  FRAME,
  readBootstrap,
  type ConnectOptions,
  type FrameClient,
  type FrameContext,
  type FrameRevokedParams,
} from "../src/frame/index.js"
import { sample, sampleText } from "./helpers/samples.js"

// The test environment is Node: no DOM. These are the few pieces of it the
// frame side touches, plus Node's own MessageChannel.

interface FakeRoot {
  props: Map<string, string>
  classes: Set<string>
  element: HTMLElement
}

function fakeRoot(): FakeRoot {
  const props = new Map<string, string>()
  const classes = new Set<string>()
  const element = {
    style: {
      setProperty(name: string, value: string): void {
        props.set(name, value)
      },
      removeProperty(name: string): string {
        const old = props.get(name) ?? ""
        props.delete(name)
        return old
      },
    },
    classList: {
      toggle(name: string, force?: boolean): boolean {
        const on = force ?? !classes.has(name)
        if (on) classes.add(name)
        else classes.delete(name)
        return on
      },
    },
    scrollHeight: 480,
  }
  return { props, classes, element: element as unknown as HTMLElement }
}

function fakeDocument(bootstrap: string | undefined, root = fakeRoot()) {
  const doc = {
    getElementById(id: string): { textContent: string } | null {
      return id === FRAME.bootstrapElementId && bootstrap !== undefined
        ? { textContent: bootstrap }
        : null
    },
    documentElement: root.element,
  }
  return { doc: doc as unknown as Document, root }
}

interface Posted {
  message: unknown
  origin: string
  ports: MessagePort[]
}

function fakeParent() {
  const posted: Posted[] = []
  const parent = {
    postMessage(message: unknown, origin: string, ports: MessagePort[] = []) {
      posted.push({ message, origin, ports })
    },
  }
  return { parent: parent as unknown as Window, posted }
}

/** Codeg's end of the port. */
function fakeHost(port: MessagePort) {
  const received: Record<string, unknown>[] = []
  const waiters: {
    match: (m: Record<string, unknown>) => boolean
    resolve: (m: Record<string, unknown>) => void
  }[] = []
  port.addEventListener("message", (event: MessageEvent) => {
    const message = event.data as Record<string, unknown>
    received.push(message)
    for (const waiter of [...waiters]) {
      if (waiter.match(message)) {
        waiters.splice(waiters.indexOf(waiter), 1)
        waiter.resolve(message)
      }
    }
  })
  port.start()
  return {
    received,
    send(message: unknown): void {
      port.postMessage(message)
    },
    next(method: string): Promise<Record<string, unknown>> {
      const found = received.find((m) => m.method === method)
      if (found !== undefined) return Promise.resolve(found)
      return new Promise((resolve) => {
        waiters.push({ match: (m) => m.method === method, resolve })
      })
    },
    close(): void {
      port.close()
    },
  }
}

type Host = ReturnType<typeof fakeHost>

const cleanups: (() => void)[] = []
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup()
  vi.useRealTimers()
})

/** Connects a frame to a fake Codeg that answers with the ready sample. */
async function connected(
  options: Omit<ConnectOptions, "document" | "parent"> = {}
): Promise<{
  client: FrameClient
  host: Host
  root: FakeRoot
  posted: Posted[]
}> {
  const { doc, root } = fakeDocument(sampleText("frame-bootstrap.json"))
  const { parent, posted } = fakeParent()
  const pending = connect({ ...options, document: doc, parent })
  const port = posted[0]?.ports[0]
  if (port === undefined) throw new Error("no port was posted")
  const host = fakeHost(port)
  host.send(sample("frame-ready.json"))
  const client = await pending
  cleanups.push(() => {
    client.close()
    host.close()
  })
  return { client, host, root, posted }
}

describe("frame bridge", () => {
  it("reads the bootstrap credential from the injected script element", () => {
    const { doc } = fakeDocument(sampleText("frame-bootstrap.json"))
    expect(readBootstrap(doc)).toEqual(sample("frame-bootstrap.json"))
    expect(() => readBootstrap(fakeDocument(undefined).doc)).toThrow(
      /bootstrap/
    )
    expect(() => readBootstrap(fakeDocument("{}").doc)).toThrow(/credential/)
  })

  it("posts the hello with the credential and one MessagePort to the parent", async () => {
    const { posted } = await connected()
    expect(posted).toHaveLength(1)
    expect(posted[0]?.message).toEqual(sample("frame-hello.json"))
    expect(posted[0]?.origin).toBe("*")
    expect(posted[0]?.ports).toHaveLength(1)
    expect(posted[0]?.ports[0]).toBeInstanceOf(MessagePort)
  })

  it("resolves connect on frame/ready with the panel and allowed methods", async () => {
    const { client, root } = await connected()
    const ready = (
      sample("frame-ready.json") as { params: Record<string, unknown> }
    ).params
    expect(client.panel).toBe("board")
    expect(client.instance).toBe("acme.jira")
    expect(client.frameId).toBe("f-1")
    expect(client.api).toEqual({ major: 1, minor: 0 })
    expect(client.methods).toEqual(ready.methods)
    expect(client.context).toEqual(ready.context)
    expect(client.revoked).toBe(false)
    expect(client.has("storage/get")).toBe(true)
    // The theme was applied to the document.
    expect(root.props.get("--background")).toBe("oklch(0.145 0 0)")
    expect(root.classes.has("dark")).toBe(true)
  })

  it("rejects connect when frame/ready does not arrive in time", async () => {
    vi.useFakeTimers()
    const { doc } = fakeDocument(sampleText("frame-bootstrap.json"))
    const { parent, posted } = fakeParent()
    const pending = connect({ document: doc, parent, timeoutMs: 1000 })
    const outcome = pending.catch((error: unknown) => error)
    cleanups.push(() => posted[0]?.ports[0]?.close())
    await vi.advanceTimersByTimeAsync(999)
    let settled = false
    void outcome.then(() => {
      settled = true
    })
    await Promise.resolve()
    expect(settled).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    await expect(outcome).resolves.toMatchObject({ code: ErrorCode.Timeout })
  })

  it("request sends frame/request and resolves with the process's result", async () => {
    const { client, host } = await connected()
    const result = client.request("moveIssue", { key: "PROJ-123", to: "Done" })
    const sent = await host.next("frame/request")
    expect(sent).toEqual(sample("frame-request.json"))
    host.send(sample("frame-request-result.json"))
    await expect(result).resolves.toEqual({ ok: true })
  })

  it("call refuses a method missing from the ready methods", async () => {
    const { client, host } = await connected()
    expect(client.has("tasks/create")).toBe(false)
    await expect(
      client.call("tasks/create", {
        folderId: "3",
        title: "x",
        prompt: "y",
      })
    ).rejects.toMatchObject({ code: ErrorCode.CapabilityDenied })
    // An allowed one goes to Codeg as the host method itself.
    const expected = sample("frame-host-call.json") as {
      method: string
      params: { folderId: string; agent: string; title: string }
    }
    const created = client.call("conversations/create", expected.params)
    const sent = await host.next("conversations/create")
    expect(sent).toMatchObject({
      method: expected.method,
      params: expected.params,
    })
    host.send({
      ...(sample("frame-host-call-result.json") as object),
      id: sent.id,
    })
    await expect(created).resolves.toEqual({ id: "57" })
    expect(host.received.some((m) => m.method === "tasks/create")).toBe(false)
  })

  it("updates the context and calls listeners on frame/context", async () => {
    const { client, host, root } = await connected()
    const seen = new Promise<FrameContext>((resolve) => {
      client.onContext(resolve)
    })
    const pushed = sample("frame-context.json") as { params: FrameContext }
    host.send(pushed)
    await expect(seen).resolves.toEqual(pushed.params)
    expect(client.context).toEqual(pushed.params)
    // The new theme replaced the old one.
    expect(root.classes.has("dark")).toBe(false)
    expect(root.props.get("--background")).toBe("oklch(1 0 0)")
    expect(root.props.has("--foreground")).toBe(false)
    expect(root.props.get("color-scheme")).toBe("light")
  })

  it("fails calls after frame/revoked", async () => {
    const { client, host } = await connected()
    const revoked = new Promise<FrameRevokedParams>((resolve) => {
      client.onRevoked(resolve)
    })
    host.send(sample("frame-revoked.json"))
    await expect(revoked).resolves.toEqual({ reason: "deactivated" })
    expect(client.revoked).toBe(true)
    await expect(client.request("refresh")).rejects.toMatchObject({
      code: ErrorCode.Unavailable,
    })
    await expect(
      client.call("storage/get", { key: "cache" })
    ).rejects.toMatchObject({ code: ErrorCode.Unavailable })
    expect(client.has("storage/get")).toBe(false)
  })

  it("clamps requestResize to FRAME.maxHeight", async () => {
    const { client, host } = await connected()
    client.requestResize(639.2)
    client.requestResize(FRAME.maxHeight * 3)
    client.requestResize(-5)
    client.requestResize(Number.NaN)
    await host.next("frame/resize")
    await vi.waitFor(() => {
      expect(
        host.received.filter((m) => m.method === "frame/resize")
      ).toHaveLength(4)
    })
    const heights = host.received
      .filter((m) => m.method === "frame/resize")
      .map((m) => (m.params as { height: number }).height)
    expect(heights).toEqual([640, FRAME.maxHeight, 0, 0])
    expect(host.received.find((m) => m.method === "frame/resize")).toEqual(
      sample("frame-resize.json")
    )
  })

  it("autoResize follows the content both ways and holds only a scrollbar's echo", async () => {
    const callbacks: ResizeObserverCallback[] = []
    const observed: unknown[] = []
    let disconnected = 0
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: ResizeObserverCallback) {
          callbacks.push(callback)
        }
        observe(target: unknown): void {
          observed.push(target)
        }
        unobserve(): void {}
        disconnect(): void {
          disconnected += 1
        }
      }
    )
    cleanups.push(() => vi.unstubAllGlobals())
    const fire = (): void => {
      for (const callback of callbacks) {
        callback([], {} as ResizeObserver)
      }
    }

    // A 300 px wide document whose body ends at `bottom` with an 8 px
    // bottom margin, and whose vertical scrollbar (when there is one) takes
    // `gutter` px; its root element is as tall as the iframe and never
    // shorter.
    const { doc, root } = fakeDocument(sampleText("frame-bootstrap.json"))
    let bottom = 120
    let gutter = 0
    // The frame's height as Codeg set it.
    let viewport = 320
    Object.defineProperty(root.element, "clientWidth", {
      configurable: true,
      get: () => 300 - gutter,
    })
    // The body fills the width the scrollbar leaves.
    const body = {
      getBoundingClientRect: () => ({
        bottom,
        height: bottom - 8,
        width: 300 - gutter,
      }),
      scrollHeight: 0,
    }
    Object.assign(doc, {
      body,
      defaultView: {
        scrollY: 0,
        innerWidth: 300,
        get innerHeight(): number {
          return viewport
        },
        getComputedStyle: () => ({ marginBottom: "8px" }),
      },
    })
    const { parent, posted } = fakeParent()
    const pending = connect({ document: doc, parent })
    const port = posted[0]?.ports[0]
    if (port === undefined) throw new Error("no port was posted")
    const host = fakeHost(port)
    host.send(sample("frame-ready.json"))
    const client = await pending
    cleanups.push(() => {
      client.close()
      host.close()
    })
    const heights = async (count: number): Promise<number[]> => {
      await vi.waitFor(() => {
        expect(
          host.received.filter((m) => m.method === "frame/resize")
        ).toHaveLength(count)
      })
      return host.received
        .filter((m) => m.method === "frame/resize")
        .map((m) => (m.params as { height: number }).height)
    }

    const resize = client.autoResize()
    expect(observed).toEqual([body])
    expect(await heights(1)).toEqual([128])

    // The content got shorter: so does the frame. The same height again
    // asks for nothing.
    bottom = 40
    fire()
    fire()
    expect(await heights(2)).toEqual([128, 48])

    // A loading state, twice in a row: taller, then back. No scrollbar went
    // away, so every shrink is taken.
    for (let round = 0; round < 2; round += 1) {
      bottom = 60
      fire()
      bottom = 40
      fire()
    }
    expect(await heights(6)).toEqual([128, 48, 68, 48, 68, 48])

    // Taller with a scrollbar; the frame grows as asked, the scrollbar
    // goes, the content is wider and back to the height before: that shrink
    // is the frame's own echo and is held (the marker shows nothing came
    // between).
    bottom = 60
    gutter = 15
    viewport = 48
    fire()
    viewport = 68
    bottom = 40
    gutter = 0
    fire()
    client.requestResize(999)
    expect(await heights(8)).toEqual([128, 48, 68, 48, 68, 48, 68, 999])

    // The content changes again: followed as usual.
    bottom = 30
    fire()
    expect(await heights(9)).toEqual([128, 48, 68, 48, 68, 48, 68, 999, 38])

    resize.dispose()
    expect(disconnected).toBe(1)

    // A given element is followed by its own height, also when its own
    // width changes while it loads (no scrollbar involved)…
    let card = { width: 240, height: 80 }
    const element = {
      getBoundingClientRect: () => ({ bottom: 0, ...card }),
      scrollHeight: 0,
    } as unknown as Element
    const followed = client.autoResize(element)
    expect(observed.at(-1)).toBe(element)
    card = { width: 160, height: 280 }
    fire()
    card = { width: 240, height: 80 }
    fire()
    expect(await heights(12)).toEqual([
      128, 48, 68, 48, 68, 48, 68, 999, 38, 80, 280, 80,
    ])
    // …and when a card outgrows a frame Codeg capped below what it asked
    // (a scrollbar) and collapses: the collapse took the scrollbar away, so
    // the shrink is taken.
    card = { width: 240, height: 5_000 }
    gutter = 15
    viewport = 80
    fire()
    viewport = 4_000
    card = { width: 240, height: 80 }
    gutter = 0
    fire()
    expect(await heights(14)).toEqual([
      128, 48, 68, 48, 68, 48, 68, 999, 38, 80, 280, 80, 5_000, 80,
    ])
    // A fixed-width card whose height follows the width the scrollbar
    // leaves (a container query): the frame grows as asked, the scrollbar
    // goes, the card is shorter again: held, though its width never moved.
    viewport = 80
    card = { width: 240, height: 160 }
    fire()
    viewport = 160
    card = { width: 240, height: 240 }
    gutter = 15
    fire()
    viewport = 240
    card = { width: 240, height: 160 }
    gutter = 0
    fire()
    client.requestResize(777)
    expect(await heights(17)).toEqual([
      128, 48, 68, 48, 68, 48, 68, 999, 38, 80, 280, 80, 5_000, 80, 160, 240,
      777,
    ])
    followed.dispose()
  })

  it("applyTheme sets the CSS variables and the dark class", () => {
    const root = fakeRoot()
    applyTheme(
      {
        theme: {
          mode: "dark",
          variables: { "--background": "black", "--ring": "red", color: "x" },
        },
        locale: "en",
      },
      root.element
    )
    expect(root.props.get("--background")).toBe("black")
    expect(root.props.get("--ring")).toBe("red")
    // Only custom properties are set.
    expect(root.props.has("color")).toBe(false)
    expect(root.props.get("color-scheme")).toBe("dark")
    expect(root.classes.has("dark")).toBe(true)
    applyTheme(
      {
        theme: { mode: "light", variables: { "--background": "white" } },
        locale: "en",
      },
      root.element
    )
    expect(root.props.get("--background")).toBe("white")
    expect(root.props.has("--ring")).toBe(false)
    expect(root.classes.has("dark")).toBe(false)
    expect(root.props.get("color-scheme")).toBe("light")
  })
})
