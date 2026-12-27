/**
 * `@spacering-net/codeg-extension/frame`: the iframe side of an iframe panel
 * (`ui: "frame"`).
 *
 * Codeg loads the panel's HTML into a sandboxed `srcdoc` iframe and injects
 * a one-time credential (`<script type="application/json"
 * id="codeg-frame-bootstrap">`). {@link connect} reads it, creates a
 * `MessageChannel`, posts the hello with one end to the parent window, and
 * waits for `frame/ready`. From then on the panel talks JSON-RPC 2.0 over the
 * port: `request(name, input)` goes to the extension's process
 * (`panel/request` for this panel), `call(method, params)` to the host API
 * methods a frame may call and to the window methods (`ui/openUrl`,
 * `ui/open`, `ui/launchPanel`, `ui/setPageAction`) and, in a mount point's
 * frame, to its mount calls (`fileViewer/read`, `fileViewer/write`,
 * `timelineItem/read`); and Codeg pushes context
 * changes (theme, locale, workspace, conversation, launch) without rebuilding
 * the iframe, and the clicks on the page's header actions (`frame/action`).
 *
 * Runs in the browser: it does not import anything Node-only.
 */

import type { CallOptions } from "../call-options.js"
import type { Disposable } from "../disposable.js"
import { CodegError, ErrorCode } from "../errors.js"
import {
  FRAME,
  type FrameHostMethodName,
  type FrameMountMethods,
  type FrameWindowMethods,
  type HostMethods,
} from "../generated/meta.js"
import type {
  ApiVersion,
  FrameActionParams,
  FrameBootstrap,
  FrameContext,
  FrameReadyParams,
  FrameRevokedParams,
  FrameWindowMessage,
  InstanceId,
  Message,
} from "../generated/types.js"
import { JsonRpcConnection, type MessageChannelLike } from "../internal/rpc.js"

export {
  FRAME,
  FRAME_HOST_METHODS,
  FRAME_MOUNT_METHODS,
  FRAME_WINDOW_METHODS,
} from "../generated/meta.js"
export type {
  FrameDirection,
  FrameHostMethodName,
  FrameMethods,
  FrameMountMethodName,
  FrameMountMethods,
  FrameWindowMethodName,
  FrameWindowMethods,
} from "../generated/meta.js"
export type {
  EmptyResult,
  FileViewerDocument,
  FileViewerReadParams,
  FileViewerWriteParams,
  FileViewerWriteResult,
  FrameActionParams,
  FrameBootstrap,
  FrameContext,
  FrameConversation,
  FrameLaunch,
  FrameReadyParams,
  FrameRequestParams,
  FrameResizeParams,
  FrameRevokedParams,
  FrameRevokeReason,
  FrameTheme,
  FrameWindowMessage,
  FrameWorkspace,
  LaunchPanelParams,
  OpenTargetKind,
  OpenTargetParams,
  OpenUrlParams,
  OpenUrlResult,
  PanelAction,
  PanelPlacement,
  SetPageActionParams,
  ThemeMode,
  TimelineItem,
  TimelineItemReadParams,
} from "../generated/types.js"
export { CodegError, ErrorCode, isCodegError } from "../errors.js"
export type { CallOptions } from "../call-options.js"
export type { Disposable } from "../disposable.js"

/**
 * Params and result of every method a frame may {@link FrameClient.call}:
 * the frame-callable host API methods, the window methods and the mount
 * calls.
 */
export type FrameCallMethods = Pick<HostMethods, FrameHostMethodName> &
  FrameWindowMethods &
  FrameMountMethods

/** The name of a method a frame may {@link FrameClient.call}. */
export type FrameCallName = keyof FrameCallMethods

/** The connected bridge of one iframe panel. */
export interface FrameClient {
  /** The host API version. */
  readonly api: ApiVersion
  /** The extension the panel belongs to. */
  readonly instance: InstanceId
  /** The panel's `id` in the manifest. */
  readonly panel: string
  /** This iframe's id; it changes when the iframe is rebuilt. */
  readonly frameId: string
  /**
   * The methods this frame may call: the frame-callable host methods it
   * holds the capabilities for, and the window methods this Codeg answers.
   */
  readonly methods: readonly string[]
  /**
   * The current context; updated before `onContext` listeners run. Its
   * `launch` is what the panel was last launched with (`ui/launchPanel`,
   * `codeg.launchPanel`), if it was: act on each `launch.id` once.
   */
  readonly context: FrameContext
  /** Whether the port was revoked (calls fail from then on). */
  readonly revoked: boolean

  /**
   * Sends a named request to the extension's process (`panel/request` for
   * this panel) and resolves with its result.
   */
  request<T = unknown>(
    name: string,
    input?: unknown,
    options?: CallOptions
  ): Promise<T>
  /**
   * Calls a host API method a frame may call, or a window method
   * (`ui/openUrl`, `ui/open`, `ui/launchPanel`, `ui/setPageAction`). Fails with
   * `capability_denied` unless it is in {@link methods} (an older Codeg
   * does not answer the window methods: check with {@link has}).
   *
   * The mount calls work only in a mount point's frame: a file viewer's
   * panel reads the file with `fileViewer/read` and, when the viewer is
   * `writable`, writes it with `fileViewer/write`; a timeline item's panel
   * reads its item with `timelineItem/read`. Codeg lists all three in either
   * kind of mount frame and answers only its own kind's (`method_not_found`
   * for the others); elsewhere they fail with `capability_denied`.
   */
  call<M extends FrameCallName>(
    method: M,
    params: FrameCallMethods[M]["params"],
    options?: CallOptions
  ): Promise<FrameCallMethods[M]["result"]>
  /** Whether this frame may call the method (it is in {@link methods}). */
  has(method: FrameCallName | (string & {})): boolean
  /** Called with the new context when Codeg pushes one (`frame/context`). */
  onContext(listener: (context: FrameContext) => void): Disposable
  /** Called once when Codeg revokes the port (`frame/revoked`). */
  onRevoked(listener: (params: FrameRevokedParams) => void): Disposable
  /**
   * Called with the action's `id` when the user clicks one of the page's
   * header actions (`contributes.panels[].actions` without a `command`,
   * API 1.3) while this frame is shown as that panel's page
   * (`frame/action`). Set an action's badge, disabled and busy state with
   * `call("ui/setPageAction", {id, …})`.
   */
  onAction(listener: (id: string) => void): Disposable
  /**
   * Asks for a height in CSS pixels (`frame/resize`); Codeg clamps it to
   * what the panel allows (at most `FRAME.maxHeight`).
   */
  requestResize(height: number): void
  /**
   * Follows the content's height with a `ResizeObserver` and asks for it as
   * it changes, taller or shorter. By default the content is the document's
   * `<body>` (its bottom edge plus its bottom margin), which, unlike the
   * root element, does not stretch to the iframe: keep it at its natural
   * height (no `height: 100%` or `vh` sizes on it). Given an element, its
   * own height is followed. While it follows, the document's root reserves
   * the room of a vertical scrollbar (`scrollbar-gutter: stable`), so a
   * scrollbar coming or going does not reflow the content and change the
   * height it asks for. A height that still keeps flipping between the
   * same two values (three flips within 250 ms: an engine without
   * `scrollbar-gutter`, or a layout that depends on the frame's own height)
   * stays at the larger one until the content asks for a third.
   */
  autoResize(element?: Element): Disposable
  /** Closes the port. */
  close(): void
}

/** Options of {@link connect}. */
export interface ConnectOptions {
  /** How long to wait for `frame/ready` (default 10 s). */
  timeoutMs?: number
  /** The document holding the bootstrap (default `document`). */
  document?: Document
  /** The window to post the hello to (default `window.parent`). */
  parent?: Window
  /**
   * Applies Codeg's theme variables to `document.documentElement` and keeps
   * them current (default `true`).
   */
  applyTheme?: boolean
}

/** How long {@link connect} waits for `frame/ready` by default. */
const DEFAULT_READY_TIMEOUT_MS = 10_000

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
}

/** Reads the bootstrap Codeg injected into the document. */
export function readBootstrap(doc?: Document): FrameBootstrap {
  const source = doc ?? globalThis.document
  const element =
    source === undefined
      ? null
      : source.getElementById(FRAME.bootstrapElementId)
  const text = element?.textContent ?? ""
  if (text.trim() === "") {
    throw new CodegError(
      ErrorCode.Unavailable,
      `no Codeg frame bootstrap (#${FRAME.bootstrapElementId}) in this document; is it shown in a Codeg iframe panel?`
    )
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new CodegError(
      ErrorCode.InvalidParams,
      "the Codeg frame bootstrap is not JSON"
    )
  }
  if (
    !isObject(parsed) ||
    typeof parsed.version !== "number" ||
    typeof parsed.credential !== "string" ||
    parsed.credential === ""
  ) {
    throw new CodegError(
      ErrorCode.InvalidParams,
      "the Codeg frame bootstrap needs a version and a credential"
    )
  }
  return { version: parsed.version, credential: parsed.credential }
}

/** A message channel over one end of a `MessageChannel`. */
function portChannel(port: MessagePort): MessageChannelLike {
  const closeListeners: (() => void)[] = []
  let closed = false
  const markClosed = (): void => {
    if (closed) return
    closed = true
    for (const listener of closeListeners.splice(0)) listener()
  }
  return {
    send(message: Message): void {
      if (closed) {
        throw new CodegError(
          ErrorCode.Unavailable,
          "the panel's port is closed"
        )
      }
      port.postMessage(message)
    },
    onMessage(receiver: (message: unknown) => void): void {
      port.addEventListener("message", (event: MessageEvent) => {
        receiver(event.data)
      })
      // Where the platform tells (Node, recent Chromium), the other end
      // closing closes this one too.
      port.addEventListener("close", () => markClosed())
      port.start()
    },
    onClose(listener: () => void): void {
      if (closed) listener()
      else closeListeners.push(listener)
    },
    close(): void {
      if (closed) return
      port.close()
      markClosed()
    },
  }
}

/**
 * Connects to Codeg: posts the hello with a fresh `MessagePort` and resolves
 * once `frame/ready` arrives. Call it once per document.
 */
export function connect(options?: ConnectOptions): Promise<FrameClient> {
  return new Promise<FrameClient>((resolve, reject) => {
    const doc = options?.document ?? globalThis.document
    const bootstrap = readBootstrap(doc)
    const parent =
      options?.parent ??
      (typeof window === "undefined" ? undefined : window.parent)
    if (parent === undefined || parent === null) {
      throw new CodegError(
        ErrorCode.Unavailable,
        "no parent window to connect to; is this document shown in a Codeg iframe panel?"
      )
    }
    const themed = options?.applyTheme ?? true
    const themeTarget =
      themed && doc !== undefined ? doc.documentElement : undefined

    const channel = new MessageChannel()
    const connection = new JsonRpcConnection(portChannel(channel.port1))

    let ready: FrameReadyParams | undefined
    let context: FrameContext | undefined
    let revoked = false
    const contextListeners = new Set<{ fn: (context: FrameContext) => void }>()
    const revokedListeners = new Set<{
      fn: (params: FrameRevokedParams) => void
    }>()
    const actionListeners = new Set<{ fn: (id: string) => void }>()

    const timeoutMs = options?.timeoutMs ?? DEFAULT_READY_TIMEOUT_MS
    const timer = setTimeout(() => {
      reject(
        new CodegError(
          ErrorCode.Timeout,
          `Codeg did not accept the panel's port within ${timeoutMs} ms (no frame/ready)`
        )
      )
      connection.close()
    }, timeoutMs)
    // Revoked or closed before `frame/ready`: give up at once.
    connection.onClose(() => {
      if (ready !== undefined) return
      clearTimeout(timer)
      reject(
        new CodegError(
          ErrorCode.Unavailable,
          "the panel's port closed before Codeg accepted it"
        )
      )
    })

    const revokedError = (): CodegError =>
      new CodegError(ErrorCode.Unavailable, "the panel's port was revoked")

    const listen = <T>(
      set: Set<{ fn: (value: T) => void }>,
      fn: (value: T) => void
    ): Disposable => {
      const entry = { fn }
      set.add(entry)
      return {
        dispose(): void {
          set.delete(entry)
        },
      }
    }

    const requestResize = (height: number): void => {
      if (revoked || connection.closed) return
      const clamped = Number.isFinite(height)
        ? Math.min(FRAME.maxHeight, Math.max(0, Math.ceil(height)))
        : 0
      try {
        connection.notify("frame/resize", { height: clamped })
      } catch {
        // The port is gone; nothing to resize.
      }
    }

    const buildClient = (params: FrameReadyParams): FrameClient => ({
      api: params.api,
      instance: params.instance,
      panel: params.panel,
      frameId: params.frameId,
      methods: Object.freeze([...params.methods]),
      get context(): FrameContext {
        return context ?? params.context
      },
      get revoked(): boolean {
        return revoked
      },
      request<T = unknown>(
        name: string,
        input?: unknown,
        callOptions?: CallOptions
      ): Promise<T> {
        if (revoked) return Promise.reject(revokedError())
        return connection.request(
          "frame/request",
          input === undefined ? { name } : { name, input },
          callOptions
        ) as Promise<T>
      },
      call<M extends FrameCallName>(
        method: M,
        callParams: FrameCallMethods[M]["params"],
        callOptions?: CallOptions
      ): Promise<FrameCallMethods[M]["result"]> {
        if (revoked) return Promise.reject(revokedError())
        if (!params.methods.includes(method)) {
          return Promise.reject(
            new CodegError(
              ErrorCode.CapabilityDenied,
              `this panel may not call \`${method}\` (not in the methods Codeg allowed for it)`
            )
          )
        }
        return connection.request(
          method,
          callParams ?? {},
          callOptions
        ) as Promise<FrameCallMethods[M]["result"]>
      },
      has(method: string): boolean {
        return !revoked && params.methods.includes(method)
      },
      onContext(listener: (context: FrameContext) => void): Disposable {
        return listen(contextListeners, listener)
      },
      onRevoked(listener: (params: FrameRevokedParams) => void): Disposable {
        return listen(revokedListeners, listener)
      },
      onAction(listener: (id: string) => void): Disposable {
        return listen(actionListeners, listener)
      },
      requestResize,
      autoResize(element?: Element): Disposable {
        const body = doc?.body ?? undefined
        // The document itself: follow its body, which keeps its content's
        // height (the root element is at least as tall as the iframe).
        const followsBody =
          element === undefined ||
          element === doc?.documentElement ||
          element === body
        const target = followsBody ? body : element
        if (target === undefined || target === null) {
          return { dispose: () => undefined }
        }
        const height = (): number =>
          followsBody ? documentHeight(target, doc) : elementHeight(target)
        const damper = createResizeDamper()
        const measure = (): void => {
          const next = damper.next(height(), Date.now())
          if (next !== null) requestResize(next)
        }
        const restoreGutter = reserveScrollbarGutter(doc)
        measure()
        if (typeof ResizeObserver === "undefined") {
          return { dispose: restoreGutter }
        }
        const observer = new ResizeObserver(measure)
        observer.observe(target)
        return {
          dispose(): void {
            observer.disconnect()
            restoreGutter()
          },
        }
      },
      close(): void {
        connection.close()
      },
    })

    connection.onNotification("frame/ready", (raw) => {
      if (ready !== undefined) return
      const malformed = (): void => {
        clearTimeout(timer)
        reject(
          new CodegError(ErrorCode.InvalidParams, "a malformed frame/ready")
        )
        connection.close()
      }
      if (
        !isObject(raw) ||
        !isObject(raw.context) ||
        !isObject(raw.context.theme) ||
        !isObject(raw.context.theme.variables) ||
        !Array.isArray(raw.methods) ||
        typeof raw.panel !== "string"
      ) {
        malformed()
        return
      }
      const params = raw as unknown as FrameReadyParams
      let client: FrameClient
      try {
        if (themeTarget !== undefined) applyTheme(params.context, themeTarget)
        client = buildClient(params)
      } catch {
        malformed()
        return
      }
      ready = params
      context = params.context
      clearTimeout(timer)
      resolve(client)
    })

    connection.onNotification("frame/context", (raw) => {
      if (ready === undefined || revoked || !isObject(raw)) return
      const next = raw as unknown as FrameContext
      context = next
      if (themeTarget !== undefined) applyTheme(next, themeTarget)
      for (const { fn } of [...contextListeners]) {
        try {
          fn(next)
        } catch (error) {
          console.error(error)
        }
      }
    })

    connection.onNotification("frame/action", (raw) => {
      if (ready === undefined || revoked || !isObject(raw)) return
      const { id } = raw as unknown as FrameActionParams
      if (typeof id !== "string" || id === "") return
      for (const { fn } of [...actionListeners]) {
        try {
          fn(id)
        } catch (error) {
          console.error(error)
        }
      }
    })

    connection.onNotification("frame/revoked", (raw) => {
      if (revoked) return
      revoked = true
      const params: FrameRevokedParams = isObject(raw)
        ? (raw as unknown as FrameRevokedParams)
        : { reason: "closed" }
      for (const { fn } of [...revokedListeners]) {
        try {
          fn(params)
        } catch (error) {
          console.error(error)
        }
      }
      connection.close({
        code: ErrorCode.Unavailable,
        message: "the panel's port was revoked",
      })
    })

    const hello: FrameWindowMessage = {
      type: FRAME.helloType,
      version: FRAME.version,
      credential: bootstrap.credential,
    }
    // The panel's document is sandboxed without allow-same-origin, so its
    // origin is opaque and the parent's origin cannot be named.
    parent.postMessage(hello, "*", [channel.port2])
  })
}

/**
 * How the document's content is measured by {@link FrameClient.autoResize}:
 * the bottom edge of `body` in the document (scrolled or not) plus its
 * bottom margin.
 */
function documentHeight(body: Element, doc: Document | undefined): number {
  const view = doc?.defaultView ?? undefined
  const scrolled = view?.scrollY ?? doc?.documentElement?.scrollTop ?? 0
  let margin = 0
  try {
    const value = view?.getComputedStyle(body).marginBottom
    margin = value === undefined ? 0 : Number.parseFloat(value) || 0
  } catch {
    // No computed style (a detached document): no margin.
  }
  return body.getBoundingClientRect().bottom + scrolled + margin
}

/** A given element's height: its box, or its content when that overflows. */
function elementHeight(element: Element): number {
  return Math.max(element.getBoundingClientRect().height, element.scrollHeight)
}

/** Per root style: how many autoResize subscriptions reserve its gutter, and what it had before. */
const gutterReservations = new WeakMap<
  CSSStyleDeclaration,
  { count: number; value: string; priority: string }
>()

/**
 * Makes the document's root reserve the room of a vertical scrollbar
 * (`scrollbar-gutter: stable`) so that the scrollbar coming or going does
 * not change the width the content lays out in; returns what releases this
 * reservation. Reservations on the same document are counted: the root's
 * own value (and its priority) comes back when the last one is released.
 */
function reserveScrollbarGutter(doc: Document | undefined): () => void {
  const style = doc?.documentElement?.style
  if (style === undefined || style === null) return () => undefined
  let reservation = gutterReservations.get(style)
  if (reservation === undefined) {
    reservation = {
      count: 0,
      value: style.getPropertyValue("scrollbar-gutter"),
      priority: style.getPropertyPriority("scrollbar-gutter"),
    }
    gutterReservations.set(style, reservation)
    style.setProperty("scrollbar-gutter", "stable")
  }
  reservation.count += 1
  const held = reservation
  let released = false
  return () => {
    if (released) return
    released = true
    held.count -= 1
    if (held.count > 0) return
    gutterReservations.delete(style)
    if (held.value === "") style.removeProperty("scrollbar-gutter")
    else style.setProperty("scrollbar-gutter", held.value, held.priority)
  }
}

/** Within this many milliseconds, flips between two heights count as a loop. */
const FLIP_WINDOW_MS = 250
/** This many flips between the same two heights within the window: a loop. */
const FLIP_LIMIT = 3

/**
 * Decides which measured heights {@link FrameClient.autoResize} asks for:
 * each new one (rounded up) except a repeat of the last, and except while
 * the heights loop. A loop is the same two heights flipping {@link
 * FLIP_LIMIT} times within {@link FLIP_WINDOW_MS} (a frame whose layout
 * depends on its own height, e.g. a scrollbar in an engine without
 * `scrollbar-gutter`): from then on the larger one is asked for and the
 * smaller one is ignored, until a third height comes.
 */
function createResizeDamper(): {
  next(height: number, now: number): number | null
} {
  let last: number | undefined
  let other: number | undefined
  let flips: number[] = []
  let held = false
  return {
    next(height: number, now: number): number | null {
      if (!Number.isFinite(height)) return null
      const rounded = Math.max(0, Math.ceil(height))
      if (rounded === last) return null
      if (last !== undefined && rounded === other) {
        // Back to the height before: one more flip between the same two.
        if (held) return null
        flips = flips.filter((at) => now - at < FLIP_WINDOW_MS)
        flips.push(now)
        if (flips.length >= FLIP_LIMIT) {
          held = true
          const larger = Math.max(rounded, last)
          if (larger === last) return null
          other = last
          last = larger
          return larger
        }
      } else {
        // A new pair. Leaving a held height does not count as a flip: the
        // content did not come from it.
        flips = last === undefined || held ? [] : [now]
        held = false
      }
      other = last
      last = rounded
      return rounded
    },
  }
}

/** The CSS variables `applyTheme` set on each element, to clear stale ones. */
const appliedVariables = new WeakMap<object, Set<string>>()
/** The elements `applyTheme` gave a font size (from the theme's zoom). */
const zoomedElements = new WeakMap<object, string>()

/** The custom property that tells the workspace background is on. */
const WS_SURFACE_ALPHA = "--ws-surface-alpha"

/** The fonts `applyTheme` registered, per document, by family and file. */
const addedFonts = new WeakMap<object, Set<string>>()

/**
 * Registers the interface font Codeg sent (`theme.font`) with the document
 * of `target`, once per family and file. Older faces stay: the family name
 * picks the newest.
 */
function addFont(
  font: FrameContext["theme"]["font"],
  target: HTMLElement
): void {
  if (
    font == null ||
    typeof font.family !== "string" ||
    typeof font.data !== "string" ||
    font.family === "" ||
    font.data === ""
  ) {
    return
  }
  const FontFaceClass = globalThis.FontFace
  const fonts = (target.ownerDocument ?? globalThis.document)?.fonts
  if (FontFaceClass === undefined || fonts === undefined) return
  const added = addedFonts.get(fonts) ?? new Set<string>()
  addedFonts.set(fonts, added)
  const key = `${font.family}\n${font.data}`
  if (added.has(key)) return
  added.add(key)
  try {
    const face = new FontFaceClass(font.family, `url(${font.data})`, {
      weight: "100 900",
      style: "normal",
    })
    fonts.add(face)
    face.load().catch(() => {})
  } catch {
    // A file the browser cannot read: the fallback fonts stay.
  }
}

/** The one `<style>` a theme's decor is in, and the mark its rules are under. */
const DECOR_STYLE_ID = "codeg-theme-decor"
const DECOR_ATTRIBUTE = "data-theme-decor"

/**
 * Puts the looks the user's theme gives components (`theme.decor`) on the
 * document `target` is the root of, or takes them off. Its rules are for a
 * whole document: another element gets none.
 */
function applyDecor(
  decor: FrameContext["theme"]["decor"],
  target: HTMLElement
): void {
  const doc = target.ownerDocument ?? globalThis.document
  if (doc === undefined || doc.documentElement !== target) return
  const current = doc.getElementById(DECOR_STYLE_ID)
  if (typeof decor !== "string" || decor === "") {
    current?.remove()
    target.removeAttribute(DECOR_ATTRIBUTE)
    return
  }
  const style = current ?? doc.createElement("style")
  if (style.textContent !== decor) style.textContent = decor
  if (current === null) {
    style.id = DECOR_STYLE_ID
    doc.head.append(style)
  }
  target.setAttribute(DECOR_ATTRIBUTE, "")
}

/**
 * Sets Codeg's theme on an element: its CSS variables, and the `dark`
 * class / `color-scheme` for the mode. With the theme's `zoom` (Codeg's
 * interface zoom, a percentage), its font size is `16px × zoom / 100`, so
 * `rem` sizes follow Codeg's zoom; without one it is left alone (16px). The
 * `data-ws-surface` attribute is there while Codeg's workspace background is
 * on (the theme has `--ws-surface-alpha`), for the UI kit's translucent
 * surfaces, and goes when it is turned off. The theme's `font` (the
 * interface font's file, when it is one Codeg bundles) is registered with
 * the element's document as a `FontFace` under its family, so
 * `--font-sans` finds it. The theme's `decor` (what the user's theme paints
 * on buttons, inputs, menus, cards and so on, API 1.7) goes into a `<style>`
 * of the document, with `data-theme-decor` on its root, when the element is
 * that root: the UI kit's components have the looks from there, and so does
 * what the page marks with `data-decor-part`.
 */
export function applyTheme(context: FrameContext, element?: HTMLElement): void {
  const target = element ?? globalThis.document?.documentElement
  if (target === undefined) return
  const variables = context.theme.variables
  const previous = appliedVariables.get(target) ?? new Set<string>()
  const current = new Set<string>()
  for (const [name, value] of Object.entries(variables)) {
    if (!name.startsWith("--") || typeof value !== "string") continue
    target.style.setProperty(name, value)
    current.add(name)
  }
  for (const name of previous) {
    if (!current.has(name)) target.style.removeProperty(name)
  }
  appliedVariables.set(target, current)
  const dark = context.theme.mode === "dark"
  target.classList.toggle("dark", dark)
  target.style.setProperty("color-scheme", dark ? "dark" : "light")

  // Older Codeg versions do not send it.
  const zoom = context.theme.zoom
  if (typeof zoom === "number" && Number.isFinite(zoom) && zoom > 0) {
    const size = `${(16 * zoom) / 100}px`
    target.style.setProperty("font-size", size)
    zoomedElements.set(target, size)
  } else if (zoomedElements.has(target)) {
    // Only the size set here: one the page set since then stays.
    if (
      target.style.getPropertyValue("font-size") === zoomedElements.get(target)
    )
      target.style.removeProperty("font-size")
    zoomedElements.delete(target)
  }

  if (typeof variables[WS_SURFACE_ALPHA] === "string") {
    target.setAttribute("data-ws-surface", "")
  } else {
    target.removeAttribute("data-ws-surface")
  }

  // Older Codeg versions, and system fonts, have none.
  addFont(context.theme.font, target)
  // Nor do older Codeg versions, and most themes, have these.
  applyDecor(context.theme.decor, target)
}

/** What `frame/ready` carried, for code that keeps its own state. */
export type FrameReady = Readonly<FrameReadyParams>
