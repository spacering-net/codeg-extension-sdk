/**
 * `@codeg/extension/frame`: the iframe side of an iframe panel
 * (`ui: "frame"`).
 *
 * Codeg loads the panel's HTML into a sandboxed `srcdoc` iframe and injects
 * a one-time credential (`<script type="application/json"
 * id="codeg-frame-bootstrap">`). {@link connect} reads it, creates a
 * `MessageChannel`, posts the hello with one end to the parent window, and
 * waits for `frame/ready`. From then on the panel talks JSON-RPC 2.0 over the
 * port: `request(name, input)` goes to the extension's process
 * (`panel/request` for this panel), `call(method, params)` to the host API
 * methods a frame may call, and Codeg pushes context changes (theme, locale,
 * workspace, conversation) without rebuilding the iframe.
 *
 * Runs in the browser: it does not import anything Node-only.
 */

import type { CallOptions } from "../call-options.js"
import type { Disposable } from "../disposable.js"
import type { FrameHostMethodName, HostMethods } from "../generated/meta.js"
import type {
  ApiVersion,
  FrameBootstrap,
  FrameContext,
  FrameReadyParams,
  FrameRevokedParams,
  InstanceId,
} from "../generated/types.js"
import { notImplemented } from "../internal/not-implemented.js"

export { FRAME, FRAME_HOST_METHODS } from "../generated/meta.js"
export type {
  FrameDirection,
  FrameHostMethodName,
  FrameMethods,
} from "../generated/meta.js"
export type {
  FrameBootstrap,
  FrameContext,
  FrameConversation,
  FrameReadyParams,
  FrameRequestParams,
  FrameResizeParams,
  FrameRevokedParams,
  FrameRevokeReason,
  FrameTheme,
  FrameWindowMessage,
  FrameWorkspace,
  ThemeMode,
} from "../generated/types.js"
export { CodegError, ErrorCode, isCodegError } from "../errors.js"
export type { CallOptions } from "../call-options.js"
export type { Disposable } from "../disposable.js"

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
  /** The host methods this frame may call (frame-callable and granted). */
  readonly methods: readonly string[]
  /** The current context; updated before `onContext` listeners run. */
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
  /** Calls a host API method a frame may call. */
  call<M extends FrameHostMethodName>(
    method: M,
    params: HostMethods[M]["params"],
    options?: CallOptions
  ): Promise<HostMethods[M]["result"]>
  /** Whether this frame may call the method (it is in {@link methods}). */
  has(method: FrameHostMethodName | (string & {})): boolean
  /** Called with the new context when Codeg pushes one (`frame/context`). */
  onContext(listener: (context: FrameContext) => void): Disposable
  /** Called once when Codeg revokes the port (`frame/revoked`). */
  onRevoked(listener: (params: FrameRevokedParams) => void): Disposable
  /**
   * Asks for a height in CSS pixels (`frame/resize`); Codeg clamps it to
   * what the panel allows (at most `FRAME.maxHeight`).
   */
  requestResize(height: number): void
  /**
   * Follows the content's height with a `ResizeObserver` (on
   * `document.documentElement` unless given) and asks for it as it changes.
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

/** Reads the bootstrap Codeg injected into the document. */
export function readBootstrap(doc?: Document): FrameBootstrap {
  // NOT_IMPLEMENTED(SDK)
  throw notImplemented("SDK", doc)
}

/**
 * Connects to Codeg: posts the hello with a fresh `MessagePort` and resolves
 * once `frame/ready` arrives. Call it once per document.
 */
export function connect(options?: ConnectOptions): Promise<FrameClient> {
  // NOT_IMPLEMENTED(SDK)
  throw notImplemented("SDK", options)
}

/**
 * Sets Codeg's theme on an element: its CSS variables, and the `dark`
 * class / `color-scheme` for the mode.
 */
export function applyTheme(context: FrameContext, element?: HTMLElement): void {
  // NOT_IMPLEMENTED(SDK)
  throw notImplemented("SDK", context, element)
}

/** What `frame/ready` carried, for code that keeps its own state. */
export type FrameReady = Readonly<FrameReadyParams>
