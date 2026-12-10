import type { CallOptions } from "../call-options.js"
import type { Disposable } from "../disposable.js"
import { CodegError, ErrorCode } from "../errors.js"
import type {
  Codeg,
  CommandHandler,
  ContribHandler,
  ContribKind,
  EventHandler,
  ExtensionDefinition,
  HookHandler,
  Logger,
  MigrateCodeg,
  NotifyNamespace,
  PanelRequestHandler,
  PanelRequestHandlers,
  RunOptions,
  ToolHandler,
} from "../extension.js"
import type { HostApi, SettingsApi } from "../generated/host-api.js"
import {
  API_VERSION,
  EVENTS,
  HOOKS,
  HOST_METHODS,
  type HostMethodSpec,
  type HostMethods,
  type HostRequestName,
} from "../generated/meta.js"
import type {
  EventName,
  Handlers,
  HookEvent,
  InitializeParams,
  InitializeResult,
  LogLevel,
  LogParams,
  NavBadgeUpdate,
  PanelContext,
  SettingsMigrateParams,
  SettingsMigrateResult,
  SettingsValues,
  StatusBarItemUpdate,
} from "../generated/types.js"
import { currentHookRun, inHookScope, runInHookScope } from "./hook-scope.js"
import { abortReason, JsonRpcConnection } from "./rpc.js"
import { lineChannel, stdioTransport } from "./stdio.js"

/**
 * The extension side of the process protocol: answers `initialize` (runs
 * `activate`, collects the registered handlers and the initial status bar
 * and badge values), dispatches `hook/run`, `command/invoke`,
 * `panel/request`, `tool/call`, `contrib/request`, `settings/migrate`,
 * `event/deliver`, `settings/changed`, handles `shutdown`/`exit`, and builds
 * the {@link Codeg} object whose host methods become requests on the
 * connection.
 *
 * Shared with `@spacering-net/codeg-extension/testing`, which drives it over an in-memory
 * connection.
 */
export interface ExtensionRuntime {
  /** The `codeg` object, once `initialize` arrived. */
  readonly codeg: Codeg | undefined
  /** Runs the handshake's extension side. */
  initialize(params: InitializeParams): Promise<InitializeResult>
  /** Resolves when the process should exit. */
  readonly done: Promise<void>
  /** Whether `shutdown` arrived (the exit code is 0 then, 1 otherwise). */
  readonly shutdownRequested: boolean
  /** Resolves once every event delivery started so far has finished. */
  settled(): Promise<void>
}

// ---------------------------------------------------------------------------
// Tables
// ---------------------------------------------------------------------------

const METHOD_SPECS = new Map<string, HostMethodSpec>(
  HOST_METHODS.map((spec): [string, HostMethodSpec] => [spec.name, spec])
)
const HOOK_EVENTS = new Set<string>(HOOKS.map((hook) => hook.event))
const EVENT_NAMES = new Set<string>(EVENTS.map((event) => event.event))

type AnyHookHandler = (
  input: unknown,
  context: { readonly signal: AbortSignal; readonly event: HookEvent }
) => unknown
type AnyEventHandler = (payload: unknown, event: string) => unknown
type AnyContribHandler = (
  input: unknown,
  context: {
    readonly signal: AbortSignal
    readonly kind: ContribKind
    readonly id: string
  }
) => unknown

/** Every `contrib/request` kind (`ContribKinds`). */
const CONTRIB_KINDS = new Set<string>([
  "toolRender",
  "slashCommand",
  "attachmentSearch",
  "attachmentResolve",
  "workspaceBadges",
  "newWorkspaceOptions",
  "newWorkspaceApply",
  "usageReport",
] satisfies ContribKind[])

/** The key of a mount point handler: its kind and contribution id. */
function contribKey(kind: string, id: string): string {
  return `${kind}\u0000${id}`
}

/** The `initialize` params of the latest runtime in this process. */
let latestParams: Readonly<InitializeParams> | undefined

/** The `initialize` params this process received, if any. */
export function currentInitializeParams():
  Readonly<InitializeParams> | undefined {
  return latestParams
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
}

interface Deferred {
  readonly promise: Promise<void>
  resolve(): void
  reject(error: unknown): void
}

function deferred(): Deferred {
  let resolveFn: ((value: void | PromiseLike<void>) => void) | undefined
  let rejectFn: ((error: unknown) => void) | undefined
  const promise = new Promise<void>((resolve, reject) => {
    resolveFn = resolve
    rejectFn = reject
  })
  // A rejection nobody waits for is not an unhandled rejection.
  promise.catch(() => undefined)
  return {
    promise,
    resolve: () => resolveFn?.(),
    reject: (error: unknown) => rejectFn?.(error),
  }
}

/** Per registry map: the token of the registration that holds each key. */
const registrationTokens = new WeakMap<object, Map<unknown, object>>()

/**
 * Registers `value` under `key`; disposing removes it unless it was replaced
 * since (by another registration, even of the same function).
 */
function register<K, V>(map: Map<K, V>, key: K, value: V): Disposable {
  let tokens = registrationTokens.get(map)
  if (tokens === undefined) {
    tokens = new Map()
    registrationTokens.set(map, tokens)
  }
  const owners = tokens
  const token = {}
  map.set(key, value)
  owners.set(key, token)
  let disposed = false
  return {
    dispose(): void {
      if (disposed) return
      disposed = true
      if (owners.get(key) === token) {
        owners.delete(key)
        map.delete(key)
      }
    },
  }
}

function describeValue(value: unknown): string {
  if (Array.isArray(value)) return "an array"
  if (value === null) return "null"
  return `a ${typeof value}`
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

// ---------------------------------------------------------------------------
// The runtime
// ---------------------------------------------------------------------------

type Phase = "new" | "activating" | "answered" | "ready" | "stopped"

/** How long `activate` may wait on host requests before they fail. */
const ACTIVATE_STALL_MS = 5000

/** Wires an extension definition to a connection. */
export function createRuntime(
  definition: ExtensionDefinition,
  connection: JsonRpcConnection,
  options?: RunOptions
): ExtensionRuntime {
  const report =
    options?.onUnhandledError ??
    ((error: unknown) => {
      console.error(error)
    })

  let phase: Phase = "new"
  let params: InitializeParams | undefined
  let codeg: Codeg | undefined
  let shutdownRequested = false

  const hooks = new Map<HookEvent, AnyHookHandler>()
  const events = new Map<EventName, Set<{ handler: AnyEventHandler }>>()
  const commands = new Map<string, CommandHandler>()
  const panels = new Map<string, Map<string, PanelRequestHandler>>()
  const tools = new Map<string, ToolHandler>()
  const contribs = new Map<string, AnyContribHandler>()
  const settingsListeners = new Set<{
    listener: (values: SettingsValues) => void
  }>()
  const localeListeners = new Set<{
    listener: (locale: string) => void
  }>()
  /** Codeg's interface language: `initialize.locale`, then `locale/changed`. */
  let currentLocale = ""

  const initialStatusBar = new Map<string, StatusBarItemUpdate>()
  const initialNavBadges = new Map<string, NavBadgeUpdate>()
  /** Notifications sent before `initialized`, in order. */
  const buffered: { method: string; params: unknown }[] = []
  const ready = deferred()
  const done = deferred()
  const inflightEvents = new Set<Promise<void>>()

  /** Ends the runtime: `done` resolves (repeating it changes nothing). */
  const stop = (): void => {
    phase = "stopped"
    ready.reject(
      new CodegError(ErrorCode.Unavailable, "the extension is stopping")
    )
    done.resolve()
  }
  connection.onClose(stop)

  // ---- calls to the host ----------------------------------------------------

  /** Why the method may not be called right now, if it may not. */
  const refusal = (spec: HostMethodSpec): CodegError | undefined => {
    if (params?.mode === "migrate" && !spec.allowedInMigration) {
      return new CodegError(
        ErrorCode.InvalidState,
        `\`${spec.name}\` cannot be called while the extension migrates its settings`
      )
    }
    if (!spec.surfaces.includes("process")) {
      return new CodegError(
        ErrorCode.MethodNotFound,
        `\`${spec.name}\` cannot be called from the extension's process`
      )
    }
    if (!spec.allowedInHook && inHookScope()) {
      return new CodegError(
        ErrorCode.InvalidState,
        `\`${spec.name}\` cannot be called while handling a hook; return the hook result first, then call it`
      )
    }
    return undefined
  }

  const hostCall = (
    method: string,
    callParams: unknown,
    callOptions?: CallOptions
  ): Promise<unknown> => {
    const spec = METHOD_SPECS.get(method)
    if (spec === undefined || spec.kind !== "request") {
      return Promise.reject(
        new CodegError(
          ErrorCode.MethodNotFound,
          `\`${method}\` is not a host API request`
        )
      )
    }
    const refused = refusal(spec)
    if (refused !== undefined) return Promise.reject(refused)
    // Read now, in the caller's async context: a call made by a hook
    // handler names its `hook/run`, so Codeg holds only that call to the
    // hook rule, not what the rest of the process does meanwhile.
    const hookRun = currentHookRun()
    switch (phase) {
      case "new":
      case "activating":
      case "answered":
        // Sent once the handshake completes (Codeg serves host calls only
        // then); awaiting it inside activate would stall the handshake.
        return waitForHandshake(method, callOptions).then((deadline) => {
          if (deadline === undefined) {
            return connection.request(
              method,
              callParams ?? {},
              callOptions,
              hookRun
            )
          }
          // Checked right before sending: a deadline that passed while the
          // call waited (its timer not run yet) must not still send it.
          const left = deadline - Date.now()
          if (left <= 0) {
            throw queuedTimeoutError(method, callOptions?.timeoutMs)
          }
          return connection.request(
            method,
            callParams ?? {},
            { ...callOptions, timeoutMs: left },
            hookRun
          )
        })
      case "ready":
        return connection.request(
          method,
          callParams ?? {},
          callOptions,
          hookRun
        )
      case "stopped":
        return Promise.reject(
          new CodegError(ErrorCode.Unavailable, "the extension is stopping")
        )
    }
  }

  /** A host request waiting for the handshake to complete. */
  interface Waiting {
    release(): void
    fail(error: unknown): void
  }
  /** Host requests made before `initialized`, in the order they were made. */
  const waiting = new Set<Waiting>()
  ready.promise.then(
    () => {
      for (const entry of [...waiting]) entry.release()
    },
    (error: unknown) => {
      for (const entry of [...waiting]) entry.fail(error)
    }
  )
  /** When `activate` started (the D85 cutoff counts from here). */
  let activateStartedAt = 0
  let stallTimer: ReturnType<typeof setTimeout> | undefined
  /** Whether the cutoff passed while `activate` still ran. */
  let stalled = false

  const stallError = (): CodegError =>
    new CodegError(
      ErrorCode.InvalidState,
      `activate has run for ${ACTIVATE_STALL_MS} ms with host requests waiting: Codeg serves host requests once the handshake is complete, so do not await them in activate`
    )

  /**
   * If `activate` is still running {@link ACTIVATE_STALL_MS} after it
   * started and host requests are waiting, it is most likely awaiting one
   * of them; they fail then (and so do later ones made while it runs), so
   * that `activate` fails with a clear error rather than running into the
   * handshake timeout.
   */
  const armStallTimer = (): void => {
    if (stallTimer !== undefined || phase !== "activating") return
    const left = activateStartedAt + ACTIVATE_STALL_MS - Date.now()
    stallTimer = setTimeout(
      () => {
        if (phase !== "activating") return
        stalled = true
        const error = stallError()
        for (const entry of [...waiting]) entry.fail(error)
      },
      Math.max(0, left)
    )
  }

  const queuedTimeoutError = (
    method: string,
    timeoutMs: number | undefined
  ): CodegError =>
    new CodegError(
      ErrorCode.Timeout,
      `\`${method}\` got no answer within ${timeoutMs ?? 0} ms`
    )

  /**
   * Waits for `initialized`, honouring the call's signal and timeout while
   * it waits; resolves with the call's deadline (`Date.now()` time by which
   * it must be sent and answered), if it has a timeout.
   */
  const waitForHandshake = (
    method: string,
    callOptions: CallOptions | undefined
  ): Promise<number | undefined> => {
    if (phase === "activating" && stalled) {
      return Promise.reject(stallError())
    }
    const signal = callOptions?.signal
    if (signal?.aborted) return Promise.reject(abortReason(signal))
    const timeoutMs = callOptions?.timeoutMs
    const deadline =
      timeoutMs === undefined ? undefined : Date.now() + timeoutMs
    return new Promise<number | undefined>((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout> | undefined
      const settle = (): void => {
        waiting.delete(entry)
        if (timer !== undefined) clearTimeout(timer)
        signal?.removeEventListener("abort", onAbort)
      }
      const entry: Waiting = {
        release(): void {
          settle()
          if (deadline !== undefined && deadline - Date.now() <= 0) {
            reject(queuedTimeoutError(method, timeoutMs))
            return
          }
          resolve(deadline)
        },
        fail(error: unknown): void {
          settle()
          reject(error)
        },
      }
      const onAbort = (): void => {
        if (signal !== undefined) entry.fail(abortReason(signal))
      }
      waiting.add(entry)
      signal?.addEventListener("abort", onAbort, { once: true })
      if (timeoutMs !== undefined) {
        timer = setTimeout(() => {
          entry.fail(queuedTimeoutError(method, timeoutMs))
        }, timeoutMs)
      }
      armStallTimer()
    })
  }

  const hostNotify = (method: string, notifyParams: unknown): void => {
    const spec = METHOD_SPECS.get(method)
    if (spec === undefined || spec.kind !== "notification") {
      throw new CodegError(
        ErrorCode.MethodNotFound,
        `\`${method}\` is not a host API notification`
      )
    }
    const refused = refusal(spec)
    if (refused !== undefined) throw refused
    if (phase === "stopped" || connection.closed) return
    if (phase === "new" || phase === "activating") {
      // Sent with the `initialize` result instead.
      if (method === "ui/statusBar") {
        const item = notifyParams as StatusBarItemUpdate
        initialStatusBar.set(item.id, item)
        return
      }
      if (method === "ui/navBadge") {
        const badge = notifyParams as NavBadgeUpdate
        initialNavBadges.set(badge.panel, badge)
        return
      }
    }
    if (phase !== "ready") {
      buffered.push({ method, params: notifyParams })
      return
    }
    connection.notify(method, notifyParams)
  }

  /** A log line from the SDK itself; never throws. */
  const sdkLog = (level: LogLevel, message: string, data?: unknown): void => {
    try {
      hostNotify(
        "log",
        data === undefined ? { level, message } : { level, message, data }
      )
    } catch (error) {
      report(error)
    }
  }

  const noteLateRegistration = (what: string, id: string): void => {
    if (phase === "answered" || phase === "ready") {
      sdkLog(
        "warn",
        `${what} \`${id}\` was registered after activate returned; Codeg only sends what was registered during activate`
      )
    }
  }

  // ---- the codeg object -----------------------------------------------------

  const buildCodeg = (init: InitializeParams): Codeg => {
    const namespaces: Record<string, Record<string, unknown>> = {}
    for (const spec of HOST_METHODS) {
      const name: string = spec.name
      const slash = name.indexOf("/")
      if (slash < 0) continue
      const namespace = name.slice(0, slash)
      const member = name.slice(slash + 1)
      const table = namespaces[namespace] ?? {}
      namespaces[namespace] = table
      table[member] =
        spec.kind === "request"
          ? (callParams?: unknown, callOptions?: CallOptions) =>
              hostCall(name, callParams, callOptions)
          : (notifyParams?: unknown) => hostNotify(name, notifyParams ?? {})
    }
    const hostApi = namespaces as unknown as Omit<HostApi, "log" | "settings">
    const settingsApi = (namespaces["settings"] ?? {}) as unknown as SettingsApi

    const logAt =
      (level: LogLevel) =>
      (message: string, data?: unknown): void =>
        hostNotify(
          "log",
          data === undefined ? { level, message } : { level, message, data }
        )
    const log: Logger = Object.assign(
      (logParams: LogParams): void => hostNotify("log", logParams),
      {
        error: logAt("error"),
        warn: logAt("warn"),
        info: logAt("info"),
        debug: logAt("debug"),
        trace: logAt("trace"),
      }
    )

    return {
      ...hostApi,
      extension: Object.freeze({ ...init.extension }),
      api: Object.freeze({ ...init.api }),
      codegVersion: init.codegVersion,
      get locale(): string {
        return currentLocale
      },
      onDidChangeLocale(listener: (locale: string) => void): Disposable {
        const entry = { listener }
        localeListeners.add(entry)
        return {
          dispose(): void {
            localeListeners.delete(entry)
          },
        }
      },
      platform: init.platform,
      mode: init.mode,
      grantedCapabilities: Object.freeze([...init.grantedCapabilities]),

      hooks: {
        on<E extends HookEvent>(event: E, handler: HookHandler<E>): Disposable {
          if (!HOOK_EVENTS.has(event)) {
            throw new CodegError(
              ErrorCode.InvalidParams,
              `Codeg has no hook \`${String(event)}\``
            )
          }
          noteLateRegistration("the hook", event)
          return register<HookEvent, AnyHookHandler>(
            hooks,
            event,
            handler as unknown as AnyHookHandler
          )
        },
      },
      events: {
        on<E extends EventName>(
          event: E,
          handler: EventHandler<E>
        ): Disposable {
          if (!EVENT_NAMES.has(event)) {
            throw new CodegError(
              ErrorCode.InvalidParams,
              `Codeg has no event \`${String(event)}\``
            )
          }
          noteLateRegistration("the event", event)
          const entry = { handler: handler as unknown as AnyEventHandler }
          let set = events.get(event)
          if (set === undefined) {
            set = new Set()
            events.set(event, set)
          }
          set.add(entry)
          const owner = set
          let disposed = false
          return {
            dispose(): void {
              if (disposed) return
              disposed = true
              owner.delete(entry)
              if (owner.size === 0 && events.get(event) === owner) {
                events.delete(event)
              }
            },
          }
        },
      },
      commands: {
        register(id: string, handler: CommandHandler): Disposable {
          noteLateRegistration("the command", id)
          return register(commands, id, handler)
        },
      },
      panels: {
        handle(
          panel: string,
          nameOrHandlers: string | PanelRequestHandlers,
          handler?: PanelRequestHandler
        ): Disposable {
          const entries: [string, PanelRequestHandler][] =
            typeof nameOrHandlers === "string"
              ? handler === undefined
                ? []
                : [[nameOrHandlers, handler]]
              : Object.entries(nameOrHandlers)
          if (entries.length === 0) {
            throw new CodegError(
              ErrorCode.InvalidParams,
              `panels.handle(${JSON.stringify(panel)}, …) needs a handler`
            )
          }
          noteLateRegistration("the panel", panel)
          let table = panels.get(panel)
          if (table === undefined) {
            table = new Map()
            panels.set(panel, table)
          }
          const owner = table
          const registrations = entries.map(([name, fn]) =>
            register(owner, name, fn)
          )
          return {
            dispose(): void {
              for (const registration of registrations) registration.dispose()
              if (owner.size === 0 && panels.get(panel) === owner) {
                panels.delete(panel)
              }
            },
          }
        },
        post(panel, update): void {
          hostNotify("ui/panelPost", { ...update, panel })
        },
      },
      tools: {
        handle(id: string, handler: ToolHandler): Disposable {
          noteLateRegistration("the tool", id)
          return register(tools, id, handler)
        },
      },
      contrib: {
        handle<K extends ContribKind>(
          kind: K,
          id: string,
          handler: ContribHandler<K>
        ): Disposable {
          if (!CONTRIB_KINDS.has(kind)) {
            throw new CodegError(
              ErrorCode.InvalidParams,
              `Codeg has no mount point request kind \`${String(kind)}\``
            )
          }
          // Not listed in the handshake: Codeg sends `contrib/request` for
          // what the manifest declares, so a late registration still works.
          return register(
            contribs,
            contribKey(kind, id),
            handler as unknown as AnyContribHandler
          )
        },
      },
      statusBar: {
        set(id, item): void {
          hostNotify("ui/statusBar", { ...item, id })
        },
      },
      nav: {
        setBadge(panel, count, tone): void {
          hostNotify(
            "ui/navBadge",
            tone === undefined ? { panel, count } : { panel, count, tone }
          )
        },
      },
      settings: {
        get: settingsApi.get,
        initial: Object.freeze({ ...init.settings }),
        onDidChange(listener: (values: SettingsValues) => void): Disposable {
          const entry = { listener }
          settingsListeners.add(entry)
          return {
            dispose(): void {
              settingsListeners.delete(entry)
            },
          }
        },
      },
      log,

      has(method: string): boolean {
        const spec = METHOD_SPECS.get(method)
        if (spec === undefined || !spec.surfaces.includes("process")) {
          return false
        }
        return (
          init.api.major === API_VERSION.major && spec.since <= init.api.minor
        )
      },
      call<M extends HostRequestName>(
        method: M,
        callParams: HostMethods[M]["params"],
        callOptions?: CallOptions
      ): Promise<HostMethods[M]["result"]> {
        return hostCall(method, callParams, callOptions) as Promise<
          HostMethods[M]["result"]
        >
      },
      // After `...hostApi`: the `notify/*` methods, callable by name too.
      notify: Object.assign(
        (method: string, notifyParams: unknown): void =>
          hostNotify(method, notifyParams),
        namespaces["notify"] ?? {}
      ) as unknown as NotifyNamespace,
    }
  }

  // ---- the handshake --------------------------------------------------------

  const handlersSnapshot = (): Handlers => {
    const handlers: Handlers = {}
    if (commands.size > 0) handlers.commands = [...commands.keys()]
    const panelIds = [...panels]
      .filter(([, table]) => table.size > 0)
      .map(([id]) => id)
    if (panelIds.length > 0) handlers.panels = panelIds
    if (hooks.size > 0) handlers.hooks = [...hooks.keys()]
    const eventNames = [...events]
      .filter(([, set]) => set.size > 0)
      .map(([name]) => name)
    if (eventNames.length > 0) handlers.events = eventNames
    if (tools.size > 0) handlers.tools = [...tools.keys()]
    return handlers
  }

  const initialize = async (
    init: InitializeParams
  ): Promise<InitializeResult> => {
    if (phase !== "new") {
      throw new CodegError(
        ErrorCode.InvalidRequest,
        "`initialize` was already received"
      )
    }
    if (
      !isObject(init) ||
      !isObject(init.api) ||
      !isObject(init.extension) ||
      !Array.isArray(init.grantedCapabilities)
    ) {
      throw new CodegError(
        ErrorCode.InvalidParams,
        "`initialize` needs api, extension, grantedCapabilities, settings, locale, platform and mode"
      )
    }
    const normalized: InitializeParams = {
      ...init,
      settings: isObject(init.settings) ? init.settings : {},
    }
    params = normalized
    latestParams = Object.freeze({ ...normalized })
    currentLocale = normalized.locale
    const built = buildCodeg(normalized)
    codeg = built
    if (normalized.mode === "migrate") {
      phase = "answered"
      return { handlers: {}, hookScopedCalls: true }
    }
    phase = "activating"
    activateStartedAt = Date.now()
    try {
      await definition.activate(built)
    } catch (error) {
      // No `stop()`: `done` must not resolve before the error answer is
      // written. Codeg ends the process after reading it.
      phase = "stopped"
      ready.reject(
        new CodegError(
          ErrorCode.Unavailable,
          "the extension failed to activate"
        )
      )
      throw error
    } finally {
      if (stallTimer !== undefined) clearTimeout(stallTimer)
    }
    if (phase !== "activating") {
      throw new CodegError(ErrorCode.Unavailable, "the extension is stopping")
    }
    phase = "answered"
    // `hookScopedCalls`: host requests made by a hook handler carry its
    // `hook/run`'s id (API 1.4), so Codeg applies the hook rule per call.
    const result: InitializeResult = {
      handlers: handlersSnapshot(),
      hookScopedCalls: true,
    }
    if (initialStatusBar.size > 0) {
      result.statusBar = [...initialStatusBar.values()]
    }
    if (initialNavBadges.size > 0) {
      result.navBadges = [...initialNavBadges.values()]
    }
    return result
  }

  connection.onRequest("initialize", (raw) =>
    initialize(raw as InitializeParams)
  )

  connection.onNotification("initialized", () => {
    if (phase !== "answered") return
    phase = "ready"
    for (const { method, params: notifyParams } of buffered.splice(0)) {
      try {
        connection.notify(method, notifyParams)
      } catch (error) {
        report(error)
      }
    }
    ready.resolve()
  })

  // ---- requests from the host -----------------------------------------------

  const requireReady = (method: string): void => {
    if (phase !== "ready" && phase !== "answered") {
      throw new CodegError(
        ErrorCode.InvalidState,
        `\`${method}\` arrived before the handshake completed`
      )
    }
  }

  const requireNormal = (method: string): void => {
    requireReady(method)
    if (params?.mode === "migrate") {
      throw new CodegError(
        ErrorCode.InvalidState,
        `\`${method}\` is not served while the extension migrates its settings`
      )
    }
  }

  connection.onRequest("hook/run", async (raw, signal, request) => {
    requireNormal("hook/run")
    if (!isObject(raw) || typeof raw.event !== "string") {
      throw new CodegError(
        ErrorCode.InvalidParams,
        "`hook/run` needs {event, payload}"
      )
    }
    const event = raw.event
    if (!HOOK_EVENTS.has(event)) {
      throw new CodegError(
        ErrorCode.InvalidParams,
        `Codeg has no hook \`${event}\``
      )
    }
    const hookEvent = event as HookEvent
    const payload = raw.payload
    const handler = hooks.get(hookEvent)
    if (handler === undefined) return null
    const output = await runInHookScope(request.id, () =>
      handler(payload, { signal, event: hookEvent })
    )
    const normalized = normalizeHookOutput(event, output)
    if (normalized.dropped.length > 0) {
      sdkLog(
        "warn",
        `the \`${event}\` handler returned fields the hook does not take; they were dropped: ${normalized.dropped.join(", ")}`,
        { hook: event, dropped: normalized.dropped }
      )
    }
    return normalized.output
  })

  connection.onRequest("command/invoke", async (raw, signal) => {
    requireNormal("command/invoke")
    if (!isObject(raw) || typeof raw.id !== "string") {
      throw new CodegError(
        ErrorCode.InvalidParams,
        "`command/invoke` needs {id, args?}"
      )
    }
    const id = raw.id
    const handler = commands.get(id)
    if (handler === undefined) {
      throw new CodegError(
        ErrorCode.NotFound,
        `no handler is registered for command \`${id}\``
      )
    }
    return handler(raw.args, { signal, command: id })
  })

  connection.onRequest("panel/request", async (raw, signal) => {
    requireNormal("panel/request")
    if (
      !isObject(raw) ||
      typeof raw.panel !== "string" ||
      typeof raw.name !== "string"
    ) {
      throw new CodegError(
        ErrorCode.InvalidParams,
        "`panel/request` needs {panel, name, input?, context?}"
      )
    }
    const panel = raw.panel
    const name = raw.name
    const handler = panels.get(panel)?.get(name)
    if (handler === undefined) {
      throw new CodegError(
        ErrorCode.NotFound,
        `no handler is registered for request \`${name}\` of panel \`${panel}\``
      )
    }
    const where: PanelContext = isObject(raw.context)
      ? (raw.context as PanelContext)
      : {}
    return handler(raw.input, { signal, panel, name, where })
  })

  connection.onRequest("tool/call", async (raw, signal) => {
    requireNormal("tool/call")
    if (!isObject(raw) || typeof raw.tool !== "string") {
      throw new CodegError(
        ErrorCode.InvalidParams,
        "`tool/call` needs {tool, input, conversationId?}"
      )
    }
    const tool = raw.tool
    const handler = tools.get(tool)
    if (handler === undefined) {
      throw new CodegError(
        ErrorCode.NotFound,
        `no handler is registered for tool \`${tool}\``
      )
    }
    const conversationId =
      typeof raw.conversationId === "string" ? raw.conversationId : undefined
    return handler(raw.input, { signal, tool, conversationId })
  })

  connection.onRequest("contrib/request", async (raw, signal) => {
    requireNormal("contrib/request")
    if (
      !isObject(raw) ||
      typeof raw.kind !== "string" ||
      typeof raw.id !== "string"
    ) {
      throw new CodegError(
        ErrorCode.InvalidParams,
        "`contrib/request` needs {kind, id, input?}"
      )
    }
    const kind = raw.kind
    const id = raw.id
    const handler = contribs.get(contribKey(kind, id))
    if (handler === undefined) {
      throw new CodegError(
        ErrorCode.NotFound,
        `no handler is registered for \`${kind}\` of \`${id}\``
      )
    }
    // Every kind's input is an object; `usageReport`'s has no fields, so
    // an absent one is the empty object.
    const input =
      raw.input === undefined && kind === "usageReport" ? {} : raw.input
    if (!isObject(input)) {
      throw new CodegError(
        ErrorCode.InvalidParams,
        `\`contrib/request\` \`${kind}\` needs an input object`
      )
    }
    return handler(input, { signal, kind: kind as ContribKind, id })
  })

  connection.onRequest(
    "settings/migrate",
    async (raw, signal): Promise<SettingsMigrateResult> => {
      requireReady("settings/migrate")
      const init = params
      if (init === undefined || init.mode !== "migrate") {
        throw new CodegError(
          ErrorCode.InvalidState,
          "`settings/migrate` is only served in migrate mode"
        )
      }
      if (!isObject(raw) || !isObject(raw.value)) {
        throw new CodegError(
          ErrorCode.InvalidParams,
          "`settings/migrate` needs {fromVersion, value, setSecretKeys?}"
        )
      }
      const migrate = definition.migrateSettings
      if (migrate === undefined) {
        throw new CodegError(
          ErrorCode.MethodNotFound,
          "the extension defines no migrateSettings"
        )
      }
      const migrateParams = raw as unknown as SettingsMigrateParams
      const built = codeg
      if (built === undefined) {
        throw new CodegError(
          ErrorCode.InvalidState,
          "`settings/migrate` arrived before the handshake completed"
        )
      }
      // Only what migrate mode serves (§4): `log` and `settings/get`.
      const migrateCodeg: MigrateCodeg = Object.freeze({
        log: built.log,
        settings: Object.freeze({ get: built.settings.get }),
      })
      const value: unknown = await migrate(migrateParams, {
        signal,
        codeg: migrateCodeg,
      })
      if (!isObject(value)) {
        throw new CodegError(
          ErrorCode.InternalError,
          `migrateSettings returned ${describeValue(value)}; it returns the migrated values as an object`
        )
      }
      // Every secret field of the new schema (`secretSettingKeys`), plus the
      // ones that have a value, as both messages report them.
      const secretKeys = new Set<string>([
        ...(Array.isArray(init.secretSettingKeys)
          ? init.secretSettingKeys
          : []),
        ...(init.setSecretKeys ?? []),
        ...(Array.isArray(migrateParams.setSecretKeys)
          ? migrateParams.setSecretKeys
          : []),
      ])
      const secrets = Object.keys(value).filter((key) => secretKeys.has(key))
      if (secrets.length > 0) {
        throw new CodegError(
          ErrorCode.InternalError,
          `migrateSettings returned secret settings (${secrets.join(", ")}); secret settings are never migrated, leave them out`,
          { secretKeys: secrets }
        )
      }
      return { value }
    }
  )

  connection.onRequest("shutdown", async () => {
    shutdownRequested = true
    if (definition.deactivate !== undefined && params?.mode !== "migrate") {
      await definition.deactivate()
    }
    return {}
  })

  // ---- notifications from the host ------------------------------------------

  connection.onNotification("event/deliver", (raw) => {
    if (phase !== "ready" || params?.mode === "migrate") return
    if (!isObject(raw) || typeof raw.event !== "string") {
      report(
        new CodegError(
          ErrorCode.InvalidParams,
          "`event/deliver` needs {event, payload}"
        )
      )
      return
    }
    const event = raw.event
    const payload = raw.payload
    const set = events.get(event as EventName)
    if (set === undefined) return
    for (const { handler } of [...set]) {
      const delivery = (async () => {
        try {
          await handler(payload, event)
        } catch (error) {
          sdkLog(
            "error",
            `the \`${event}\` handler failed: ${errorMessage(error)}`
          )
        }
      })()
      inflightEvents.add(delivery)
      void delivery.finally(() => inflightEvents.delete(delivery))
    }
  })

  connection.onNotification("locale/changed", (raw) => {
    if (!isObject(raw) || typeof raw.locale !== "string" || raw.locale === "") {
      report(
        new CodegError(
          ErrorCode.InvalidParams,
          "`locale/changed` needs {locale}"
        )
      )
      return
    }
    if (raw.locale === currentLocale) return
    currentLocale = raw.locale
    const failed = (error: unknown): void => {
      sdkLog(
        "error",
        `an onDidChangeLocale listener failed: ${errorMessage(error)}`
      )
    }
    for (const { listener } of [...localeListeners]) {
      try {
        // An async listener's rejection is reported, not left unhandled.
        const returned: unknown = listener(currentLocale)
        if (returned instanceof Promise) returned.catch(failed)
      } catch (error) {
        failed(error)
      }
    }
  })

  connection.onNotification("settings/changed", (raw) => {
    if (!isObject(raw) || !isObject(raw.values)) {
      report(
        new CodegError(
          ErrorCode.InvalidParams,
          "`settings/changed` needs {values}"
        )
      )
      return
    }
    const values: SettingsValues = { values: raw.values }
    const failed = (error: unknown): void => {
      sdkLog(
        "error",
        `a settings.onDidChange listener failed: ${errorMessage(error)}`
      )
    }
    for (const { listener } of [...settingsListeners]) {
      try {
        // An async listener's rejection is reported, not left unhandled.
        const returned: unknown = listener(values)
        if (returned instanceof Promise) returned.catch(failed)
      } catch (error) {
        failed(error)
      }
    }
  })

  connection.onNotification("exit", () => {
    stop()
    connection.close()
  })

  return {
    get codeg(): Codeg | undefined {
      return codeg
    },
    initialize,
    done: done.promise,
    get shutdownRequested(): boolean {
      return shutdownRequested
    },
    async settled(): Promise<void> {
      while (inflightEvents.size > 0) {
        await Promise.all([...inflightEvents])
      }
    },
  }
}

/** Runs an extension over stdin/stdout (or `options.transport`). */
export async function runOverStdio(
  definition: ExtensionDefinition,
  options?: RunOptions
): Promise<void> {
  const report =
    options?.onUnhandledError ??
    ((error: unknown) => {
      console.error(error)
    })
  const ownTransport = options?.transport === undefined
  const transport = options?.transport ?? stdioTransport(report)
  const channel = lineChannel(transport, { onProtocolError: report })
  const connection = new JsonRpcConnection(channel, {
    onProtocolError: report,
  })
  const runtime = createRuntime(definition, connection, options)
  await runtime.done
  connection.close()
  if (ownTransport && typeof process !== "undefined") {
    // Let what was written to stdout reach Codeg before exiting.
    await new Promise<void>((resolve) => {
      process.stdout.write("", () => resolve())
    })
    process.exit(runtime.shutdownRequested ? 0 : 1)
  }
}

// ---------------------------------------------------------------------------
// Hook results
// ---------------------------------------------------------------------------

type FieldCheck = (value: unknown) => boolean

const isStringOrNull: FieldCheck = (value) =>
  value === null || typeof value === "string"
const isStringArray: FieldCheck = (value) =>
  Array.isArray(value) && value.every((entry) => typeof entry === "string")
const isStringMap: FieldCheck = (value) =>
  isObject(value) &&
  Object.values(value).every((entry) => typeof entry === "string")
/** `Deny.reason` is a string (Codeg reads a missing one as empty). */
const isDeny: FieldCheck = (value) =>
  value === null ||
  (isObject(value) &&
    (value.reason === undefined || typeof value.reason === "string"))
const isMcpList: FieldCheck = (value) =>
  Array.isArray(value) &&
  value.every(
    (entry) =>
      isObject(entry) &&
      typeof entry.id === "string" &&
      (entry.enabled === undefined ||
        entry.enabled === null ||
        typeof entry.enabled === "boolean") &&
      (entry.env === undefined || isStringMap(entry.env))
  )
const isAppendList: FieldCheck = (value) =>
  Array.isArray(value) &&
  value.every(
    (entry) =>
      isObject(entry) &&
      typeof entry.text === "string" &&
      (entry.visible === undefined || typeof entry.visible === "boolean")
  )
/**
 * `permission.request` decisions use the Agent Client Protocol's spelling
 * (`reject_once`, not `deny`), plus `ask`.
 */
const PERMISSION_DECISIONS = new Set<string>([
  "allow_once",
  "allow_always",
  "reject_once",
  "reject_always",
  "ask",
])
const isDecision: FieldCheck = (value) =>
  typeof value === "string" && PERMISSION_DECISIONS.has(value)

/** The fields each hook takes (plan §7, the whitelist), with their checks. */
const HOOK_OUTPUT_FIELDS: Readonly<
  Record<string, Readonly<Record<string, FieldCheck>>>
> = {
  "session.open.before": {
    env: isStringMap,
    mcp: isMcpList,
    instructions: isStringArray,
    deny: isDeny,
  },
  "prompt.before": {
    replace: isStringOrNull,
    removeAttachments: isStringArray,
    append: isAppendList,
    deny: isDeny,
  },
  "permission.request": {
    decision: isDecision,
    reason: isStringOrNull,
  },
  "hostTool.before": {
    deny: isDeny,
  },
}

/**
 * Checks a hook handler's result against the hook's output shape: drops
 * fields the hook does not take, and fails a result Codeg would count as
 * invalid.
 *
 * `undefined` and `null` become `null` (no change). A field outside the
 * hook's whitelist is dropped and named in `dropped`. A result that is not
 * an object, or a field the hook takes whose value has the wrong shape
 * (`decision: "deny"`), throws a {@link CodegError} (`internal_error`),
 * which the runtime answers as an error: Codeg then applies the hook's
 * `onError`, and an approval chain that saw it can no longer allow (plan
 * §7.4). Silently dropping such a field would turn a broken result into a
 * valid one.
 */
export function normalizeHookOutput(
  event: string,
  output: unknown
): { output: unknown; dropped: string[] } {
  if (!Object.hasOwn(HOOK_OUTPUT_FIELDS, event)) {
    throw new CodegError(
      ErrorCode.InvalidParams,
      `Codeg has no hook \`${event}\``
    )
  }
  const fields = HOOK_OUTPUT_FIELDS[event] ?? {}
  if (output === undefined || output === null) {
    return { output: null, dropped: [] }
  }
  if (!isObject(output)) {
    throw new CodegError(
      ErrorCode.InternalError,
      `the \`${event}\` handler returned ${describeValue(output)}; a hook handler returns its output object, or nothing`
    )
  }
  const kept: Record<string, unknown> = {}
  const dropped: string[] = []
  const invalid: string[] = []
  for (const [key, value] of Object.entries(output)) {
    if (value === undefined) continue
    const check = Object.hasOwn(fields, key) ? fields[key] : undefined
    if (check === undefined) {
      dropped.push(key)
    } else if (!check(value)) {
      invalid.push(key)
    } else {
      kept[key] = value
    }
  }
  if (invalid.length > 0) {
    throw new CodegError(
      ErrorCode.InternalError,
      `the \`${event}\` handler returned an invalid ${invalid.join(", ")}`,
      { hook: event, invalid }
    )
  }
  return { output: kept, dropped }
}
