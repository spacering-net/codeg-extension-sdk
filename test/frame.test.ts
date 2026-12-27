import { afterEach, describe, expect, it, vi } from "vitest"

import {
  applyTheme,
  connect,
  ErrorCode,
  FRAME,
  FRAME_MOUNT_METHODS,
  FRAME_WINDOW_METHODS,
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
  attributes: Map<string, string>
  element: HTMLElement
}

function fakeRoot(): FakeRoot {
  const props = new Map<string, string>()
  const priorities = new Map<string, string>()
  const classes = new Set<string>()
  const attributes = new Map<string, string>()
  const element = {
    style: {
      setProperty(name: string, value: string, priority = ""): void {
        props.set(name, value)
        priorities.set(name, priority)
      },
      removeProperty(name: string): string {
        const old = props.get(name) ?? ""
        props.delete(name)
        priorities.delete(name)
        return old
      },
      getPropertyValue(name: string): string {
        return props.get(name) ?? ""
      },
      getPropertyPriority(name: string): string {
        return priorities.get(name) ?? ""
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
    setAttribute(name: string, value: string): void {
      attributes.set(name, value)
    },
    removeAttribute(name: string): void {
      attributes.delete(name)
    },
    scrollHeight: 480,
  }
  return {
    props,
    classes,
    attributes,
    element: element as unknown as HTMLElement,
  }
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
    expect(client.api).toEqual(ready.api)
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

  it("calls the window methods Codeg lists in frame/ready", async () => {
    const { client, host } = await connected()
    for (const method of FRAME_WINDOW_METHODS) {
      expect(client.has(method)).toBe(true)
    }
    const expected = sample("frame-window-call.json") as {
      method: "ui/openUrl"
      params: { url: string }
    }
    const opened = client.call(expected.method, expected.params)
    const sent = await host.next("ui/openUrl")
    expect(sent).toMatchObject({
      method: expected.method,
      params: expected.params,
    })
    host.send({
      ...(sample("frame-window-call-result.json") as object),
      id: sent.id,
    })
    await expect(opened).resolves.toEqual({ opened: true })
  })

  it("refuses a window method an older Codeg did not list", async () => {
    const { doc } = fakeDocument(sampleText("frame-bootstrap.json"))
    const { parent, posted } = fakeParent()
    const pending = connect({ document: doc, parent })
    const port = posted[0]?.ports[0]
    if (port === undefined) throw new Error("no port was posted")
    const host = fakeHost(port)
    const ready = sample("frame-ready.json") as {
      params: { methods: string[]; api: unknown }
    }
    host.send({
      ...ready,
      params: {
        ...ready.params,
        api: { major: 1, minor: 1 },
        methods: ready.params.methods.filter((m) => !m.startsWith("ui/")),
      },
    })
    const client = await pending
    cleanups.push(() => {
      client.close()
      host.close()
    })
    expect(client.has("ui/launchPanel")).toBe(false)
    await expect(
      client.call("ui/launchPanel", { panel: "page", launch: { key: "X-1" } })
    ).rejects.toMatchObject({ code: ErrorCode.CapabilityDenied })
    await expect(
      client.call("ui/open", { kind: "task", id: "7" })
    ).rejects.toMatchObject({ code: ErrorCode.CapabilityDenied })
    expect(
      host.received.some((m) => m.method?.toString().startsWith("ui/"))
    ).toBe(false)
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
    expect(client.context.launch?.id).toBe("3f1c2a9e-launch")
    // The new theme replaced the old one.
    expect(root.classes.has("dark")).toBe(false)
    expect(root.props.get("--background")).toBe("oklch(1 0 0)")
    expect(root.props.has("--foreground")).toBe(false)
    expect(root.props.get("color-scheme")).toBe("light")
  })

  it("calls onAction listeners with the id on frame/action", async () => {
    const { client, host } = await connected()
    const seen: string[] = []
    const other: string[] = []
    const first = client.onAction((id) => seen.push(id))
    client.onAction((id) => other.push(id))
    host.send(sample("frame-action.json"))
    await vi.waitFor(() => {
      expect(seen).toEqual(["refresh"])
    })
    expect(other).toEqual(["refresh"])
    // A disposed listener hears no more; a malformed one reaches nobody.
    first.dispose()
    host.send({ jsonrpc: "2.0", method: "frame/action", params: {} })
    host.send({
      jsonrpc: "2.0",
      method: "frame/action",
      params: { id: "settings" },
    })
    await vi.waitFor(() => {
      expect(other).toEqual(["refresh", "settings"])
    })
    expect(seen).toEqual(["refresh"])
  })

  it("sets a page action's state with ui/setPageAction", async () => {
    const { client, host } = await connected()
    expect(client.has("ui/setPageAction")).toBe(true)
    const expected = sample("frame-window-call-set-page-action.json") as {
      method: "ui/setPageAction"
      params: { id: string; badge: number; busy: boolean }
    }
    const set = client.call(expected.method, expected.params)
    const sent = await host.next("ui/setPageAction")
    expect(sent).toMatchObject({
      method: expected.method,
      params: expected.params,
    })
    host.send({ jsonrpc: "2.0", id: sent.id, result: {} })
    await expect(set).resolves.toEqual({})
  })

  it("makes a mount point's calls, typed, when Codeg lists them", async () => {
    const { doc } = fakeDocument(sampleText("frame-bootstrap.json"))
    const { parent, posted } = fakeParent()
    const pending = connect({ document: doc, parent })
    const port = posted[0]?.ports[0]
    if (port === undefined) throw new Error("no port was posted")
    const host = fakeHost(port)
    const ready = sample("frame-ready.json") as {
      params: { methods: string[] }
    }
    // A mount frame: Codeg lists all three mount calls there.
    host.send({
      ...ready,
      params: {
        ...ready.params,
        methods: [...ready.params.methods, ...FRAME_MOUNT_METHODS],
      },
    })
    const client = await pending
    cleanups.push(() => {
      client.close()
      host.close()
    })
    expect(FRAME_MOUNT_METHODS).toEqual([
      "fileViewer/read",
      "fileViewer/write",
      "timelineItem/read",
    ])
    expect(client.has("fileViewer/read")).toBe(true)

    const read = client.call("fileViewer/read", {})
    const sentRead = await host.next("fileViewer/read")
    expect(sentRead).toMatchObject({ method: "fileViewer/read", params: {} })
    host.send({
      jsonrpc: "2.0",
      id: sentRead.id,
      result: { path: "a.md", content: "# A", revision: 3, writable: true },
    })
    const file = await read
    expect(file.revision).toBe(3)

    const write = client.call("fileViewer/write", {
      content: "# B",
      baseRevision: file.revision,
      save: true,
    })
    const sentWrite = await host.next("fileViewer/write")
    expect(sentWrite).toMatchObject({
      params: { content: "# B", baseRevision: 3, save: true },
    })
    host.send({ jsonrpc: "2.0", id: sentWrite.id, result: { revision: 4 } })
    await expect(write).resolves.toEqual({ revision: 4 })
  })

  it("refuses the mount calls in a frame Codeg did not list them for", async () => {
    const { client } = await connected()
    expect(client.has("timelineItem/read")).toBe(false)
    await expect(client.call("timelineItem/read", {})).rejects.toMatchObject({
      code: ErrorCode.CapabilityDenied,
    })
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

  it("autoResize follows the content both ways, reserves the scrollbar's room and breaks a loop", async () => {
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
    let now = 1_000_000
    const realNow = Date.now
    Date.now = () => now
    cleanups.push(() => {
      Date.now = realNow
      vi.unstubAllGlobals()
    })
    const fire = (): void => {
      for (const callback of callbacks) {
        callback([], {} as ResizeObserver)
      }
    }

    // A document whose body ends at `bottom` with an 8 px bottom margin.
    const { doc, root } = fakeDocument(sampleText("frame-bootstrap.json"))
    let bottom = 120
    const body = {
      getBoundingClientRect: () => ({ bottom, height: bottom - 8 }),
      scrollHeight: 0,
    }
    Object.assign(doc, {
      body,
      defaultView: {
        scrollY: 0,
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

    // The root reserves the scrollbar's room while the document is
    // followed (a scrollbar coming or going does not reflow the content).
    const resize = client.autoResize()
    expect(observed).toEqual([body])
    expect(root.props.get("scrollbar-gutter")).toBe("stable")
    expect(await heights(1)).toEqual([128])

    // The content got shorter: so does the frame. The same height again
    // asks for nothing.
    bottom = 40
    fire()
    fire()
    expect(await heights(2)).toEqual([128, 48])

    // A loading state, taller and back, twice, each a second apart: every
    // shrink is taken.
    for (let round = 0; round < 2; round += 1) {
      now += 1_000
      bottom = 60
      fire()
      now += 1_000
      bottom = 40
      fire()
    }
    expect(await heights(6)).toEqual([128, 48, 68, 48, 68, 48])

    // Taller and straight back once (a card that grew while it loaded and
    // collapsed): the shrink is taken.
    now += 1_000
    bottom = 232
    fire()
    now += 10
    bottom = 152
    fire()
    expect(await heights(8)).toEqual([128, 48, 68, 48, 68, 48, 240, 160])

    // The same two heights flipping fast (the layout depends on the
    // frame's own height): at the third flip the larger one stays, and
    // later flips ask for nothing.
    now += 10
    bottom = 232
    fire()
    for (let flip = 0; flip < 3; flip += 1) {
      now += 10
      bottom = 152
      fire()
      now += 10
      bottom = 232
      fire()
    }
    client.requestResize(999)
    expect(await heights(10)).toEqual([
      128, 48, 68, 48, 68, 48, 240, 160, 240, 999,
    ])

    // A third height: followed as usual, both ways.
    now += 10
    bottom = 30
    fire()
    now += 10
    bottom = 152
    fire()
    expect(await heights(12)).toEqual([
      128, 48, 68, 48, 68, 48, 240, 160, 240, 999, 38, 160,
    ])

    // Held again, then a loading cycle right after a third height released
    // it: leaving the held height is not a flip, so the cycle is followed.
    now += 1_000
    bottom = 232
    fire()
    for (let flip = 0; flip < 2; flip += 1) {
      now += 10
      bottom = 152
      fire()
      now += 10
      bottom = 232
      fire()
    }
    now += 1_000
    bottom = 112
    fire()
    now += 10
    bottom = 232
    fire()
    now += 10
    bottom = 112
    fire()
    expect(await heights(18)).toEqual([
      128, 48, 68, 48, 68, 48, 240, 160, 240, 999, 38, 160, 240, 160, 240, 120,
      240, 120,
    ])

    resize.dispose()
    expect(disconnected).toBe(1)
    expect(root.props.has("scrollbar-gutter")).toBe(false)

    // A given element is followed by its own height, both ways.
    now += 1_000
    let card = { width: 240, height: 80 }
    const element = {
      getBoundingClientRect: () => ({ bottom: 0, ...card }),
      scrollHeight: 0,
    } as unknown as Element
    const followed = client.autoResize(element)
    expect(observed.at(-1)).toBe(element)
    expect(root.props.get("scrollbar-gutter")).toBe("stable")
    now += 1_000
    card = { width: 160, height: 280 }
    fire()
    now += 1_000
    card = { width: 240, height: 80 }
    fire()
    expect(await heights(21)).toEqual([
      128, 48, 68, 48, 68, 48, 240, 160, 240, 999, 38, 160, 240, 160, 240, 120,
      240, 120, 80, 280, 80,
    ])
    followed.dispose()
    expect(root.props.has("scrollbar-gutter")).toBe(false)

    // Overlapping subscriptions share the reservation, in either disposal
    // order, and the root's own value and priority come back at the end.
    root.element.style.setProperty("scrollbar-gutter", "auto", "important")
    for (const order of ["first-first", "last-first"] as const) {
      const first = client.autoResize()
      const second = client.autoResize(element)
      expect(root.props.get("scrollbar-gutter")).toBe("stable")
      const [early, late] =
        order === "first-first" ? [first, second] : [second, first]
      early.dispose()
      expect(root.props.get("scrollbar-gutter")).toBe("stable")
      late.dispose()
      expect(root.props.get("scrollbar-gutter")).toBe("auto")
      expect(root.element.style.getPropertyPriority("scrollbar-gutter")).toBe(
        "important"
      )
    }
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

  it("applyTheme sizes the root font from the theme's zoom, and leaves it without one", () => {
    const root = fakeRoot()
    const theme = (zoom?: number): FrameContext["theme"] =>
      zoom === undefined
        ? { mode: "light", variables: {} }
        : { mode: "light", variables: {}, zoom }
    applyTheme({ theme: theme(), locale: "en" }, root.element)
    expect(root.props.has("font-size")).toBe(false)
    applyTheme({ theme: theme(110), locale: "en" }, root.element)
    expect(root.props.get("font-size")).toBe("17.6px")
    applyTheme({ theme: theme(80), locale: "en" }, root.element)
    expect(root.props.get("font-size")).toBe("12.8px")
    applyTheme({ theme: theme(300), locale: "en" }, root.element)
    expect(root.props.get("font-size")).toBe("48px")
    // An older Codeg (no zoom) after one that sent it: back to 16px.
    applyTheme({ theme: theme(), locale: "en" }, root.element)
    expect(root.props.has("font-size")).toBe(false)
  })

  it("applyTheme keeps a font size the page set after a zoom, when zoom goes away", () => {
    const root = fakeRoot()
    applyTheme(
      { theme: { mode: "light", variables: {}, zoom: 110 }, locale: "en" },
      root.element
    )
    root.element.style.setProperty("font-size", "20px")
    applyTheme(
      { theme: { mode: "light", variables: {} }, locale: "en" },
      root.element
    )
    expect(root.props.get("font-size")).toBe("20px")
  })

  it("applyTheme leaves a font size it did not set", () => {
    const root = fakeRoot()
    root.element.style.setProperty("font-size", "14px")
    applyTheme(
      { theme: { mode: "light", variables: {} }, locale: "en" },
      root.element
    )
    expect(root.props.get("font-size")).toBe("14px")
  })

  it("applyTheme marks the root data-ws-surface while the theme has --ws-surface-alpha", () => {
    const root = fakeRoot()
    applyTheme(
      {
        theme: { mode: "light", variables: { "--ws-surface-alpha": "0.4" } },
        locale: "en",
      },
      root.element
    )
    expect(root.attributes.get("data-ws-surface")).toBe("")
    expect(root.props.get("--ws-surface-alpha")).toBe("0.4")
    // The background turned off: the variable is gone, and so is the mark.
    applyTheme(
      { theme: { mode: "light", variables: {} }, locale: "en" },
      root.element
    )
    expect(root.attributes.has("data-ws-surface")).toBe(false)
    expect(root.props.has("--ws-surface-alpha")).toBe(false)
  })

  it("applyTheme leaves an element that is not a document's root without the decor", () => {
    const root = fakeRoot()
    applyTheme(
      { theme: { mode: "light", variables: {}, decor: "a{}" }, locale: "en" },
      root.element
    )
    expect(root.attributes.has("data-theme-decor")).toBe(false)
  })

  describe("applyTheme and the theme's font", () => {
    /** A fake `FontFace` and `document.fonts`, recording what is added. */
    function fakeFonts(failLoad = false) {
      class FakeFontFace {
        family: string
        source: string
        descriptors: unknown
        loads = 0
        constructor(family: string, source: string, descriptors: unknown) {
          this.family = family
          this.source = source
          this.descriptors = descriptors
        }
        load(): Promise<this> {
          this.loads += 1
          return failLoad
            ? Promise.reject(new Error("bad font"))
            : Promise.resolve(this)
        }
      }
      vi.stubGlobal("FontFace", FakeFontFace)
      const added: FakeFontFace[] = []
      const element = Object.assign(fakeRoot().element, {
        ownerDocument: {
          fonts: { add: (face: FakeFontFace) => added.push(face) },
        },
      }) as unknown as HTMLElement
      return { element, added }
    }
    const font = {
      family: "Inter Variable",
      data: "data:font/woff2;base64,d09GMg==",
    }
    const withFont = (value?: typeof font): FrameContext => ({
      theme:
        value === undefined
          ? { mode: "light", variables: {} }
          : { mode: "light", variables: {}, font: value },
      locale: "en",
    })

    afterEach(() => {
      vi.unstubAllGlobals()
    })

    it("registers the font once per family and file, and loads it", () => {
      const { element, added } = fakeFonts()
      applyTheme(withFont(font), element)
      expect(added).toHaveLength(1)
      expect(added[0]).toMatchObject({
        family: "Inter Variable",
        source: `url(${font.data})`,
        descriptors: { weight: "100 900", style: "normal" },
        loads: 1,
      })
      // The same font again (every frame/context has it): nothing new.
      applyTheme(withFont(font), element)
      applyTheme(withFont({ ...font }), element)
      expect(added).toHaveLength(1)
      // Another font: added too; the earlier one stays.
      applyTheme(
        withFont({
          family: "Geist Variable",
          data: "data:font/woff2;base64,AA==",
        }),
        element
      )
      expect(added.map((face) => face.family)).toEqual([
        "Inter Variable",
        "Geist Variable",
      ])
    })

    it("adds nothing without a font (a system font, an older Codeg)", () => {
      const { element, added } = fakeFonts()
      applyTheme(withFont(), element)
      applyTheme(withFont({ family: "", data: "" }), element)
      expect(added).toHaveLength(0)
    })

    it("ignores a font that fails to load", async () => {
      const { element, added } = fakeFonts(true)
      applyTheme(withFont(font), element)
      expect(added).toHaveLength(1)
      await Promise.resolve()
    })

    it("does nothing where there is no FontFace", () => {
      const root = fakeRoot()
      expect(() => applyTheme(withFont(font), root.element)).not.toThrow()
    })
  })
})
