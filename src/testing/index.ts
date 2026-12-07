/**
 * `@codeg/extension/testing`: run an extension against a fake Codeg, without
 * starting Codeg.
 *
 * ```ts
 * import { createTestHost } from "@codeg/extension/testing"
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
 * methods fail with `invalid_state` while a hook runs. `storage/*`,
 * `settings/get` and `secrets/*` have in-memory defaults; any other method
 * answers what {@link TestHost.mock} set, or fails with `unavailable`.
 */

import type { Extension } from "../extension.js"
import type {
  EventMap,
  HookMap,
  HostMethodName,
  HostMethods,
  HostRequestName,
} from "../generated/meta.js"
import type {
  ApiVersion,
  Capability,
  EventName,
  HookEvent,
  InitializeExtension,
  InitializeResult,
  LogParams,
  NavBadgeUpdate,
  PanelContext,
  PanelPost,
  PlatformKey,
  RunMode,
  SettingsMigrateParams,
  SettingsMigrateResult,
  StatusBarItemUpdate,
} from "../generated/types.js"
import { notImplemented } from "../internal/not-implemented.js"

/** How the fake Codeg starts the extension (the `initialize` params). */
export interface TestHostOptions {
  /** The extension's identity; defaults to `test.extension`, activation `test`. */
  extension?: Partial<InitializeExtension>
  /** Granted capabilities (default: none). */
  grantedCapabilities?: Capability[]
  /** The settings values (default: none). */
  settings?: Record<string, unknown>
  /** Secret values, by key (default: none). */
  secrets?: Record<string, string>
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
  /** Whether it was made while a hook ran. */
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
  /** Runs a settings migration (`settings/migrate`); load with `mode: "migrate"`. */
  migrateSettings(params: SettingsMigrateParams): Promise<SettingsMigrateResult>
  /** Changes the settings and sends `settings/changed`. */
  setSettings(values: Record<string, unknown>): Promise<void>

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
  // NOT_IMPLEMENTED(SDK)
  throw notImplemented("SDK", options)
}
