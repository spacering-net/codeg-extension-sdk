/**
 * `@spacering-net/codeg-extension/testing`: run an extension against a fake Codeg, without
 * starting Codeg.
 *
 * ```ts
 * import { createTestHost } from "@spacering-net/codeg-extension/testing"
 * import extension from "../src/index.js"
 *
 * const host = createTestHost({ grantedCapabilities: ["hooks:prompt"] })
 * await host.load(extension)
 * const out = await host.runHook("prompt.before", { agent: "claude_code", kind: "prompt", origin: { kind: "user" }, text: "fix PROJ-1" })
 * host.mock("conversations/get", { … })
 * host.assertCalled("storage/get", { key: "cache" })
 * ```
 *
 * The host runs the real SDK runtime over an in-memory connection, so
 * handshake, cancellation and hook-result checks behave as in Codeg. Host
 * calls are checked like Codeg's gateway does: the method must exist, be
 * callable from the process, its capability must be granted, and mutating
 * methods fail with `invalid_state` when made by a hook handler that has not
 * answered yet (calls made meanwhile elsewhere in the extension, such as by
 * an event handler, are not held to that). `storage/*`,
 * `settings/get` and `secrets/*` have in-memory defaults; any other method
 * answers what {@link TestHost.mock} set, or fails with `unavailable`.
 */

import { tmpdir } from "node:os"
import { join } from "node:path"

import { CodegError, ErrorCode } from "../errors.js"
import type { ContribKind, ContribKinds, Extension } from "../extension.js"
import {
  API_VERSION,
  HOST_METHODS,
  PROTOCOL_METHODS,
  type EventMap,
  type HookMap,
  type HostMethodName,
  type HostMethods,
  type HostMethodSpec,
  type HostRequestName,
  type ProtocolMethodSpec,
} from "../generated/meta.js"
import type {
  ApiVersion,
  Capability,
  EventName,
  HookEvent,
  InitializeExtension,
  InitializeParams,
  InitializeResult,
  LogParams,
  NavBadgeUpdate,
  PanelContext,
  PanelPost,
  PlatformKey,
  RequestId,
  RunMode,
  SettingsMigrateParams,
  SettingsMigrateResult,
  StatusBarItemUpdate,
} from "../generated/types.js"
import type { CallOptions } from "../call-options.js"
import { createMemoryPipe } from "../internal/memory-channel.js"
import { JsonRpcConnection } from "../internal/rpc.js"
import { createRuntime, type ExtensionRuntime } from "../internal/runtime.js"

/** How the fake Codeg starts the extension (the `initialize` params). */
export interface TestHostOptions {
  /** The extension's identity; defaults to `test.extension`, activation `test`. */
  extension?: Partial<InitializeExtension>
  /** Granted capabilities (default: none). */
  grantedCapabilities?: Capability[]
  /** The settings values (default: none). */
  settings?: Record<string, unknown>
  /**
   * Secret values, by key (default: none): what `secrets/*` reads and
   * writes. In `migrate` mode their keys are also reported as the secret
   * settings that have a value (`setSecretKeys`) and among every secret
   * setting (`secretSettingKeys`), and left out of the settings.
   */
  secrets?: Record<string, string>
  /**
   * In `migrate` mode: secret settings of the new schema that have no value
   * (default: none). Reported, with the keys of `secrets`, as every secret
   * setting (`secretSettingKeys`), and left out of the settings.
   */
  secretSettingKeys?: string[]
  /** Default `en`. */
  locale?: string
  /** Default: the platform the tests run on. */
  platform?: PlatformKey
  /** Default: the SDK's `API_VERSION`. */
  api?: ApiVersion
  /** Default `normal`. */
  mode?: RunMode
  /** Default `0.0.0-test`. */
  codegVersion?: string
  /** Timeout of each request to the extension, like Codeg's (default: Codeg's per method). */
  timeoutMs?: number
}

/** A fake answer for a host request: a value, or a function of the params. */
export type HostMethodMock<M extends HostRequestName> =
  | HostMethods[M]["result"]
  | ((
      params: HostMethods[M]["params"],
      call: RecordedCall<M>
    ) => HostMethods[M]["result"] | Promise<HostMethods[M]["result"]>)

/** One call the extension made to the host. */
export interface RecordedCall<M extends HostMethodName = HostMethodName> {
  readonly method: M
  readonly params: HostMethods[M]["params"]
  /**
   * Whether it was made while handling a hook, as Codeg decides it: tagged
   * with a `hook/run` not answered yet (or, from an extension that does not
   * announce `hookScopedCalls`, made while any hook ran).
   */
  readonly inHook: boolean
  /** How it ended: the result, or the error the host answered. */
  readonly outcome:
    | { readonly ok: true; readonly result: unknown }
    | { readonly ok: false; readonly error: { code: number; message: string } }
    | { readonly ok: "pending" }
}

/** Options of a request the host sends to the extension. */
export interface TestRequestOptions {
  /** Overrides {@link TestHostOptions.timeoutMs}. */
  timeoutMs?: number
  /** Cancels the request (`$/cancelRequest`). */
  signal?: AbortSignal
}

/** The fake Codeg. */
export interface TestHost {
  /** Runs the handshake: `initialize`, `activate`, `initialized`. */
  load(extension: Extension): Promise<InitializeResult>
  /** Sends `shutdown` then `exit`; runs `deactivate`. */
  unload(): Promise<void>
  /** What the extension answered to `initialize`, once loaded. */
  readonly initializeResult: InitializeResult | undefined

  /** Runs one hook in the extension (`hook/run`); `null` = no change. */
  runHook<E extends HookEvent>(
    event: E,
    input: HookMap[E]["input"],
    options?: TestRequestOptions
  ): Promise<HookMap[E]["output"] | null>
  /** Delivers an event (`event/deliver`) and waits for its handlers. */
  emit<E extends EventName>(event: E, payload: EventMap[E]): Promise<void>
  /** Invokes a command (`command/invoke`). */
  invokeCommand(
    id: string,
    args?: unknown,
    options?: TestRequestOptions
  ): Promise<unknown>
  /** Sends a panel request (`panel/request`). */
  requestPanel(
    panel: string,
    name: string,
    input?: unknown,
    context?: PanelContext,
    options?: TestRequestOptions
  ): Promise<unknown>
  /** Calls a model tool (`tool/call`). */
  callTool(
    tool: string,
    input: unknown,
    conversationId?: string,
    options?: TestRequestOptions
  ): Promise<unknown>
  /**
   * Sends a mount point request (`contrib/request`) with the kind's input,
   * e.g. `requestContrib("slashCommand", "issue", { args: "", draft: "/issue" })`
   * (`usageReport`: `{}`).
   * The answer is what the handler returned; Codeg's schema check of it is
   * not run here.
   */
  requestContrib<K extends ContribKind>(
    kind: K,
    id: string,
    input: ContribKinds[K]["input"],
    options?: TestRequestOptions
  ): Promise<ContribKinds[K]["result"]>
  /** Runs a settings migration (`settings/migrate`); load with `mode: "migrate"`. */
  migrateSettings(params: SettingsMigrateParams): Promise<SettingsMigrateResult>
  /** Changes the settings and sends `settings/changed`. */
  setSettings(values: Record<string, unknown>): Promise<void>
  /** Changes Codeg's interface language and sends `locale/changed`. */
  setLocale(locale: string): Promise<void>

  /** Fakes a host request's answer (replaces an earlier mock). */
  mock<M extends HostRequestName>(method: M, answer: HostMethodMock<M>): void
  /** The calls the extension made, optionally only to one method. */
  calls<M extends HostMethodName>(method?: M): RecordedCall<M>[]
  /**
   * Asserts the extension called the method (with params deeply containing
   * `params`, when given); returns the last matching call.
   */
  assertCalled<M extends HostMethodName>(
    method: M,
    params?: Partial<HostMethods[M]["params"]>
  ): RecordedCall<M>
  /** Asserts the extension never called the method. */
  assertNotCalled(method: HostMethodName): void

  /** `ui/panelPost` notifications, in order. */
  readonly panelPosts: readonly PanelPost[]
  /** The current status bar items, by id (initial values included). */
  readonly statusBar: ReadonlyMap<string, StatusBarItemUpdate>
  /** The current navigation badges, by panel (initial values included). */
  readonly navBadges: ReadonlyMap<string, NavBadgeUpdate>
  /** `log` lines, in order. */
  readonly logs: readonly LogParams[]
  /** The extension's storage (`storage/*`). */
  readonly storage: Map<string, unknown>
  /** The extension's secrets (`secrets/*`). */
  readonly secrets: Map<string, string>

  /** Forgets recorded calls and notifications (not mocks, storage or secrets). */
  clearRecords(): void
}

/** Creates a fake Codeg. */
export function createTestHost(options?: TestHostOptions): TestHost {
  const hostOptions: TestHostOptions = options ?? {}
  const mode: RunMode = hostOptions.mode ?? "normal"
  const granted = new Set<string>(hostOptions.grantedCapabilities ?? [])
  let settings: Record<string, unknown> = { ...(hostOptions.settings ?? {}) }
  let locale = hostOptions.locale ?? "en"
  const storage = new Map<string, unknown>()
  const secrets = new Map<string, string>(
    Object.entries(hostOptions.secrets ?? {})
  )
  const mocks = new Map<string, unknown>()
  const records: CallRecord[] = []
  const panelPosts: PanelPost[] = []
  const statusBar = new Map<string, StatusBarItemUpdate>()
  const navBadges = new Map<string, NavBadgeUpdate>()
  const logs: LogParams[] = []
  /** `hook/run` requests sent and not answered yet, by {@link idKey}. */
  const hookRuns = new Set<string>()
  let runtime: ExtensionRuntime | undefined
  let initializeResult: InitializeResult | undefined

  const [hostEnd, extensionEnd] = createMemoryPipe()
  const report = (error: unknown): void => {
    console.error(error)
  }
  // The ids of the `hook/run` requests the host wrote: `runHook` takes the
  // one it sent, to tell the calls its handler makes (tagged with it) from
  // any other.
  const sentHookRuns: RequestId[] = []
  const send = hostEnd.send.bind(hostEnd)
  hostEnd.send = (message) => {
    if (
      "method" in message &&
      "id" in message &&
      message.method === "hook/run"
    ) {
      sentHookRuns.push(message.id)
    }
    return send(message)
  }
  const host = new JsonRpcConnection(hostEnd, { onProtocolError: report })

  /**
   * Whether a call tagged `hookRun` is made while handling a hook, by
   * Codeg's rule: from an extension that announced `hookScopedCalls`, when
   * the tag names a `hook/run` not answered yet; from any other, when any
   * `hook/run` is not answered yet.
   */
  const inHook = (hookRun: RequestId | undefined): boolean => {
    if (initializeResult?.hookScopedCalls !== true) return hookRuns.size > 0
    return hookRun !== undefined && hookRuns.has(idKey(hookRun))
  }

  // ---- the gateway ----------------------------------------------------------

  /** The gateway's checks, in Codeg's order. */
  const authorize = (
    spec: HostMethodSpec,
    inHookNow: boolean
  ): CodegError | undefined => {
    if (mode === "migrate" && !spec.allowedInMigration) {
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
    if (spec.capability !== null && !granted.has(spec.capability)) {
      return new CodegError(
        ErrorCode.CapabilityDenied,
        `\`${spec.name}\` needs the \`${spec.capability}\` capability`
      )
    }
    if (inHookNow && !spec.allowedInHook) {
      return new CodegError(
        ErrorCode.InvalidState,
        `\`${spec.name}\` cannot be called while handling a hook; return the hook result first, then call it`
      )
    }
    return undefined
  }

  const keyOf = (params: unknown, method: string): string => {
    if (isObject(params) && typeof params.key === "string") return params.key
    throw new CodegError(ErrorCode.InvalidParams, `\`${method}\` needs a key`)
  }

  /** The secret settings' keys (in `migrate` mode they are never shown). */
  const secretSettingKeys = (): Set<string> =>
    new Set([...secrets.keys(), ...(hostOptions.secretSettingKeys ?? [])])

  const visibleSettings = (): Record<string, unknown> => {
    if (mode !== "migrate") return { ...settings }
    const hidden = secretSettingKeys()
    return Object.fromEntries(
      Object.entries(settings).filter(([key]) => !hidden.has(key))
    )
  }

  /** The in-memory defaults of `storage/*`, `settings/get` and `secrets/*`. */
  const builtIn = (
    method: string,
    params: unknown
  ): { value: unknown } | undefined => {
    switch (method) {
      case "storage/get": {
        const key = keyOf(params, method)
        return {
          value: storage.has(key)
            ? { found: true, value: storage.get(key) }
            : { found: false },
        }
      }
      case "storage/set": {
        const key = keyOf(params, method)
        storage.set(key, isObject(params) ? params.value : undefined)
        return { value: {} }
      }
      case "storage/delete":
        return { value: { deleted: storage.delete(keyOf(params, method)) } }
      case "storage/keys": {
        const prefix =
          isObject(params) && typeof params.prefix === "string"
            ? params.prefix
            : ""
        return {
          value: {
            keys: [...storage.keys()]
              .filter((key) => key.startsWith(prefix))
              .sort(),
          },
        }
      }
      case "settings/get": {
        const values = visibleSettings()
        const keys =
          isObject(params) && Array.isArray(params.keys)
            ? new Set<unknown>(params.keys)
            : undefined
        return {
          value: {
            values:
              keys === undefined
                ? values
                : Object.fromEntries(
                    Object.entries(values).filter(([key]) => keys.has(key))
                  ),
          },
        }
      }
      case "secrets/get": {
        const secret = secrets.get(keyOf(params, method))
        return { value: secret === undefined ? {} : { value: secret } }
      }
      case "secrets/set": {
        const key = keyOf(params, method)
        if (!isObject(params) || typeof params.value !== "string") {
          throw new CodegError(
            ErrorCode.InvalidParams,
            "`secrets/set` needs a string value"
          )
        }
        secrets.set(key, params.value)
        return { value: {} }
      }
      case "secrets/delete":
        return { value: { deleted: secrets.delete(keyOf(params, method)) } }
      default:
        return undefined
    }
  }

  const answer = async (
    method: string,
    params: unknown,
    record: CallRecord
  ): Promise<unknown> => {
    if (mocks.has(method)) {
      const mock = mocks.get(method)
      if (typeof mock === "function") {
        const fn = mock as (params: unknown, call: CallRecord) => unknown
        return await fn(params, record)
      }
      return mock
    }
    const fallback = builtIn(method, params)
    if (fallback !== undefined) return fallback.value
    throw new CodegError(
      ErrorCode.Unavailable,
      `the test host has no answer for \`${method}\`; fake one with host.mock(${JSON.stringify(method)}, …)`
    )
  }

  const serve = async (
    spec: HostMethodSpec,
    params: unknown,
    hookRun: RequestId | undefined
  ): Promise<unknown> => {
    const record: CallRecord = {
      method: spec.name as HostMethodName,
      params: params as CallRecord["params"],
      inHook: inHook(hookRun),
      outcome: { ok: "pending" },
    }
    records.push(record)
    try {
      const refused = authorize(spec, record.inHook)
      if (refused !== undefined) throw refused
      const result = (await answer(spec.name, params, record)) ?? null
      record.outcome = { ok: true, result }
      return result
    } catch (error) {
      const failure =
        error instanceof CodegError
          ? error
          : new CodegError(
              ErrorCode.InternalError,
              error instanceof Error ? error.message : String(error)
            )
      record.outcome = {
        ok: false,
        error: { code: failure.code, message: failure.message },
      }
      throw failure
    }
  }

  const receive = (spec: HostMethodSpec, params: unknown): void => {
    // Notifications carry no tag (and every one is allowed in a hook).
    const inHookNow = inHook(undefined)
    const refused = authorize(spec, inHookNow)
    records.push({
      method: spec.name as HostMethodName,
      params: params as CallRecord["params"],
      inHook: inHookNow,
      outcome:
        refused === undefined
          ? { ok: true, result: null }
          : {
              ok: false,
              error: { code: refused.code, message: refused.message },
            },
    })
    if (refused !== undefined) return
    switch (spec.name) {
      case "log":
        logs.push(params as LogParams)
        break
      case "ui/panelPost":
        panelPosts.push(params as PanelPost)
        break
      case "ui/statusBar": {
        const item = params as StatusBarItemUpdate
        statusBar.set(item.id, item)
        break
      }
      case "ui/navBadge": {
        const badge = params as NavBadgeUpdate
        navBadges.set(badge.panel, badge)
        break
      }
    }
  }

  for (const spec of HOST_METHODS) {
    const entry: HostMethodSpec = spec
    if (entry.kind === "request") {
      host.onRequest(entry.name, (params, _signal, request) =>
        serve(entry, params, request.hookRun)
      )
    } else {
      host.onNotification(entry.name, (params) => receive(entry, params))
    }
  }

  // ---- requests to the extension --------------------------------------------

  const requestOptions = (
    method: string,
    given?: TestRequestOptions
  ): CallOptions => {
    const callOptions: CallOptions = {}
    const timeoutMs =
      given?.timeoutMs ?? hostOptions.timeoutMs ?? protocolTimeout(method)
    if (timeoutMs !== undefined) callOptions.timeoutMs = timeoutMs
    if (given?.signal !== undefined) callOptions.signal = given.signal
    return callOptions
  }

  const loaded = (): ExtensionRuntime => {
    if (runtime === undefined) {
      throw new Error("load the extension first: await host.load(extension)")
    }
    return runtime
  }

  const initializeParams = (): InitializeParams => {
    const id = hostOptions.extension?.id ?? "test.extension"
    const extension: InitializeExtension = {
      id,
      instance: id,
      activation: "test",
      name: "Test extension",
      version: "0.0.0",
      dataDir: join(tmpdir(), "codeg-extension-test", id),
      ...hostOptions.extension,
    }
    const params: InitializeParams = {
      api: hostOptions.api ?? {
        major: API_VERSION.major,
        minor: API_VERSION.minor,
      },
      codegVersion: hostOptions.codegVersion ?? "0.0.0-test",
      extension,
      grantedCapabilities: [...(hostOptions.grantedCapabilities ?? [])],
      settings: visibleSettings(),
      locale,
      platform: hostOptions.platform ?? currentPlatform(),
      mode,
    }
    if (mode === "migrate" && secrets.size > 0) {
      params.setSecretKeys = [...secrets.keys()].sort()
    }
    const allSecretKeys = secretSettingKeys()
    if (mode === "migrate" && allSecretKeys.size > 0) {
      params.secretSettingKeys = [...allSecretKeys].sort()
    }
    return params
  }

  const testHost: TestHost = {
    async load(extension: Extension): Promise<InitializeResult> {
      if (runtime !== undefined) {
        throw new Error("this test host already loaded an extension")
      }
      const connection = new JsonRpcConnection(extensionEnd, {
        onProtocolError: report,
      })
      runtime = createRuntime(extension.definition, connection, {
        onUnhandledError: report,
      })
      const result = (await host.request(
        "initialize",
        initializeParams(),
        requestOptions("initialize")
      )) as InitializeResult
      initializeResult = result
      for (const item of result.statusBar ?? []) statusBar.set(item.id, item)
      for (const badge of result.navBadges ?? []) {
        navBadges.set(badge.panel, badge)
      }
      host.notify("initialized", undefined)
      await hostEnd.flushed()
      return result
    },

    async unload(): Promise<void> {
      if (runtime === undefined || host.closed) return
      const running = runtime
      try {
        await host.request("shutdown", {}, requestOptions("shutdown"))
      } finally {
        // Like Codeg: the process is ended whether or not shutdown worked
        // (a failing or slow deactivate still rejects here).
        if (!host.closed) {
          host.notify("exit", undefined)
          await hostEnd.flushed()
          await running.done
          host.close()
        }
      }
    },

    get initializeResult(): InitializeResult | undefined {
      return initializeResult
    },

    async runHook<E extends HookEvent>(
      event: E,
      input: HookMap[E]["input"],
      given?: TestRequestOptions
    ): Promise<HookMap[E]["output"] | null> {
      loaded()
      sentHookRuns.length = 0
      const answer = host.request(
        "hook/run",
        { event, payload: input },
        requestOptions("hook/run", given)
      )
      // Written synchronously by `request`, unless it failed at once.
      const sent = sentHookRuns.pop()
      const key = sent === undefined ? undefined : idKey(sent)
      if (key !== undefined) hookRuns.add(key)
      try {
        return (await answer) as HookMap[E]["output"] | null
      } finally {
        if (key !== undefined) hookRuns.delete(key)
      }
    },

    async emit<E extends EventName>(
      event: E,
      payload: EventMap[E]
    ): Promise<void> {
      const running = loaded()
      host.notify("event/deliver", { event, payload })
      await hostEnd.flushed()
      await running.settled()
    },

    async invokeCommand(
      id: string,
      args?: unknown,
      given?: TestRequestOptions
    ): Promise<unknown> {
      loaded()
      return host.request(
        "command/invoke",
        args === undefined ? { id } : { id, args },
        requestOptions("command/invoke", given)
      )
    },

    async requestPanel(
      panel: string,
      name: string,
      input?: unknown,
      context?: PanelContext,
      given?: TestRequestOptions
    ): Promise<unknown> {
      loaded()
      const params: Record<string, unknown> = { panel, name }
      if (input !== undefined) params.input = input
      if (context !== undefined) params.context = context
      return host.request(
        "panel/request",
        params,
        requestOptions("panel/request", given)
      )
    },

    async callTool(
      tool: string,
      input: unknown,
      conversationId?: string,
      given?: TestRequestOptions
    ): Promise<unknown> {
      loaded()
      return host.request(
        "tool/call",
        conversationId === undefined
          ? { tool, input: input ?? null }
          : { tool, input: input ?? null, conversationId },
        requestOptions("tool/call", given)
      )
    },

    async requestContrib<K extends ContribKind>(
      kind: K,
      id: string,
      input: ContribKinds[K]["input"],
      given?: TestRequestOptions
    ): Promise<ContribKinds[K]["result"]> {
      loaded()
      return (await host.request(
        "contrib/request",
        input === undefined ? { kind, id } : { kind, id, input },
        requestOptions("contrib/request", given)
      )) as ContribKinds[K]["result"]
    },

    async migrateSettings(
      params: SettingsMigrateParams
    ): Promise<SettingsMigrateResult> {
      loaded()
      return (await host.request(
        "settings/migrate",
        params,
        requestOptions("settings/migrate")
      )) as SettingsMigrateResult
    },

    async setSettings(values: Record<string, unknown>): Promise<void> {
      settings = { ...values }
      if (runtime === undefined) return
      host.notify("settings/changed", { values: visibleSettings() })
      await hostEnd.flushed()
    },

    async setLocale(next: string): Promise<void> {
      locale = next
      if (runtime === undefined) return
      host.notify("locale/changed", { locale: next })
      await hostEnd.flushed()
    },

    mock<M extends HostRequestName>(
      method: M,
      answer: HostMethodMock<M>
    ): void {
      mocks.set(method, answer)
    },

    calls<M extends HostMethodName>(method?: M): RecordedCall<M>[] {
      const matching =
        method === undefined
          ? [...records]
          : records.filter((record) => record.method === method)
      return matching as unknown as RecordedCall<M>[]
    },

    assertCalled<M extends HostMethodName>(
      method: M,
      params?: Partial<HostMethods[M]["params"]>
    ): RecordedCall<M> {
      const ofMethod = records.filter((record) => record.method === method)
      for (let i = ofMethod.length - 1; i >= 0; i--) {
        const record = ofMethod[i]
        if (
          record !== undefined &&
          (params === undefined || contains(record.params, params))
        ) {
          return record as unknown as RecordedCall<M>
        }
      }
      const wanted =
        params === undefined ? "" : ` with params containing ${show(params)}`
      const seen =
        ofMethod.length === 0
          ? `it was never called${describeOthers(records)}`
          : `its ${ofMethod.length} call(s) had params:\n${ofMethod
              .map((record) => `  - ${show(record.params)}`)
              .join("\n")}`
      throw new TestHostAssertionError(
        `expected the extension to call \`${method}\`${wanted}, but ${seen}`
      )
    },

    assertNotCalled(method: HostMethodName): void {
      const ofMethod = records.filter((record) => record.method === method)
      if (ofMethod.length > 0) {
        throw new TestHostAssertionError(
          `expected the extension not to call \`${method}\`, but it did ${ofMethod.length} time(s):\n${ofMethod
            .map((record) => `  - ${show(record.params)}`)
            .join("\n")}`
        )
      }
    },

    get panelPosts(): readonly PanelPost[] {
      return panelPosts
    },
    get statusBar(): ReadonlyMap<string, StatusBarItemUpdate> {
      return statusBar
    },
    get navBadges(): ReadonlyMap<string, NavBadgeUpdate> {
      return navBadges
    },
    get logs(): readonly LogParams[] {
      return logs
    },
    get storage(): Map<string, unknown> {
      return storage
    },
    get secrets(): Map<string, string> {
      return secrets
    },

    clearRecords(): void {
      records.length = 0
      panelPosts.length = 0
      logs.length = 0
    },
  }
  return testHost
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** The failure of {@link TestHost.assertCalled} and {@link TestHost.assertNotCalled}. */
export class TestHostAssertionError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "AssertionError"
  }
}

/** A recorded call, as the host keeps it (fields filled in as it goes). */
interface CallRecord {
  method: HostMethodName
  params: HostMethods[HostMethodName]["params"]
  inHook: boolean
  outcome: RecordedCall["outcome"]
}

const PROTOCOL_TIMEOUTS = new Map<string, number | undefined>(
  PROTOCOL_METHODS.map(
    (method: ProtocolMethodSpec): [string, number | undefined] => [
      method.name,
      method.timeoutMs,
    ]
  )
)

/** Codeg's own timeout for a request it sends the extension. */
function protocolTimeout(method: string): number | undefined {
  return PROTOCOL_TIMEOUTS.get(method)
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
}

/** Set key of a request id: `1` and `"1"` are different ids. */
function idKey(id: RequestId): string {
  return typeof id === "number" ? `n:${id}` : `s:${id}`
}

/** Whether `actual` deeply contains `expected` (objects: at least its keys). */
function contains(actual: unknown, expected: unknown): boolean {
  if (Object.is(actual, expected)) return true
  if (Array.isArray(expected)) {
    return (
      Array.isArray(actual) &&
      actual.length === expected.length &&
      expected.every((entry, i) => contains(actual[i], entry))
    )
  }
  if (isObject(expected)) {
    return (
      isObject(actual) &&
      Object.entries(expected).every(([key, value]) =>
        contains(actual[key], value)
      )
    )
  }
  return false
}

function show(value: unknown): string {
  try {
    return JSON.stringify(value) ?? String(value)
  } catch {
    return String(value)
  }
}

function describeOthers(records: readonly CallRecord[]): string {
  if (records.length === 0) return " (no host calls were recorded)"
  const methods = [...new Set(records.map((record) => record.method))]
  return ` (recorded calls: ${methods.join(", ")})`
}

/** The platform the tests run on, in Codeg's spelling. */
function currentPlatform(): PlatformKey {
  const platform = typeof process === "undefined" ? "linux" : process.platform
  const arch = typeof process === "undefined" ? "x64" : process.arch
  const os =
    platform === "win32"
      ? "windows"
      : platform === "darwin"
        ? "darwin"
        : "linux"
  const cpu = arch === "arm64" ? "aarch64" : "x86_64"
  return `${os}-${cpu}` as PlatformKey
}
