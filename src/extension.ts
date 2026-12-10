import type { CallOptions } from "./call-options.js"
import type { Disposable } from "./disposable.js"
import type { HostApi, NotifyApi, SettingsApi } from "./generated/host-api.js"
import type {
  EventMap,
  HookMap,
  HostMethodName,
  HostMethods,
  HostNotificationName,
  HostRequestName,
} from "./generated/meta.js"
import type {
  ApiVersion,
  AttachmentResolveInput,
  AttachmentResolveResult,
  AttachmentSearchInput,
  AttachmentSearchResult,
  Capability,
  EventName,
  HookEvent,
  InitializeExtension,
  InitializeParams,
  LogParams,
  NavBadgeTone,
  NewWorkspaceApplyInput,
  NewWorkspaceApplyResult,
  NewWorkspaceOptionsInput,
  NewWorkspaceOptionsResult,
  PanelContext,
  PanelPost,
  PlatformKey,
  RunMode,
  SettingsMigrateParams,
  SettingsMigrateResult,
  SettingsValues,
  SlashCommandInput,
  SlashCommandResult,
  StatusBarItemUpdate,
  ToolRenderInput,
  ToolRenderResult,
  UsageReportInput,
  UsageReportResult,
  WorkspaceBadgesInput,
  WorkspaceBadgesResult,
} from "./generated/types.js"
import { currentInitializeParams, runOverStdio } from "./internal/runtime.js"

// ---------------------------------------------------------------------------
// Handlers and their contexts
// ---------------------------------------------------------------------------

/** What every handler is told about the request it handles. */
export interface RequestContext {
  /**
   * Aborted when Codeg gives up on the request (`$/cancelRequest`: its
   * timeout passed, the user cancelled, the extension is being stopped).
   * Pass it on to long work; the answer is ignored once it is aborted.
   */
  readonly signal: AbortSignal
}

/** What a hook handler is told besides the hook's input. */
export interface HookContext extends RequestContext {
  /** Which hook runs. */
  readonly event: HookEvent
}

/**
 * Handles one hook. Return the hook's output; returning nothing (or `null`,
 * or `{}`) changes nothing. Throwing counts as an error and is handled by the
 * manifest's `onError` for this hook.
 *
 * The handler, and whatever it starts until it returns, may only call
 * read-only host methods, `log`, `notify/*`, `ui/*`, `storage/*`,
 * `settings/get` and `secrets/*`; anything else fails with `invalid_state`
 * (return first, then call). The rest of the extension is not held to that
 * meanwhile: an event handler or a command running at the same time calls
 * as usual.
 */
export type HookHandler<E extends HookEvent> = (
  input: HookMap[E]["input"],
  context: HookContext
) =>
  | HookMap[E]["output"]
  | null
  | undefined
  | void
  | Promise<HookMap[E]["output"] | null | undefined | void>

/** Handles one event. Events are delivered best-effort and never replayed. */
export type EventHandler<E extends EventName> = (
  payload: EventMap[E],
  event: E
) => void | Promise<void>

/** What a command handler is told besides the command's arguments. */
export interface CommandContext extends RequestContext {
  /** The command's `id` in the manifest. */
  readonly command: string
}

/**
 * Handles one command (from the command palette, its keybinding, a status
 * bar item or `codeg-cli extension …`). The result goes back to the caller as
 * is; the palette ignores it.
 */
export type CommandHandler = (
  args: unknown,
  context: CommandContext
) => unknown | Promise<unknown>

/** What a panel request handler is told besides the request's input. */
export interface PanelRequestContext extends RequestContext {
  /** The panel's `id` in the manifest. */
  readonly panel: string
  /** The request's name. */
  readonly name: string
  /** Where the panel is shown. */
  readonly where: PanelContext
}

/**
 * Handles one named request of a panel: a declarative panel's
 * `codeg.request` action or an iframe panel's `request(name, input)`. The
 * result goes back to the panel as is.
 */
export type PanelRequestHandler = (
  input: unknown,
  context: PanelRequestContext
) => unknown | Promise<unknown>

/** Handlers for a panel's requests, by request name. */
export type PanelRequestHandlers = Readonly<Record<string, PanelRequestHandler>>

/** What a model tool handler is told besides the tool's input. */
export interface ToolCallContext extends RequestContext {
  /** The tool's `id` in the manifest. */
  readonly tool: string
  /** The calling agent's conversation, when known. */
  readonly conversationId: string | undefined
}

/**
 * Handles one model tool (`contributes.tools`). The input already matches
 * the tool's declared input schema. A string result is given to the agent as
 * text; an object result as its JSON text plus structured content.
 */
export type ToolHandler = (
  input: unknown,
  context: ToolCallContext
) => unknown | Promise<unknown>

/**
 * The input and result of each `contrib/request` kind: what Codeg asks for
 * one of the extension's phase-two mount points (`contributes.toolRenderers`,
 * `slashCommands`, `attachmentSources`, `workspaceBadges`,
 * `newWorkspaceItems`, `usageSources`) and what the handler answers. Codeg
 * checks the answer against the kind's schema and limits before using it.
 */
export interface ContribKinds {
  /** How a tool call matching a `toolRenderers` entry looks. */
  toolRender: { input: ToolRenderInput; result: ToolRenderResult }
  /** What a `slashCommands` entry does when chosen. */
  slashCommand: { input: SlashCommandInput; result: SlashCommandResult }
  /** Search an `attachmentSources` entry. */
  attachmentSearch: {
    input: AttachmentSearchInput
    result: AttachmentSearchResult
  }
  /** The text snapshot of an attachment chosen from a search. */
  attachmentResolve: {
    input: AttachmentResolveInput
    result: AttachmentResolveResult
  }
  /** The badges of the visible workspace rows. */
  workspaceBadges: {
    input: WorkspaceBadgesInput
    result: WorkspaceBadgesResult
  }
  /** The options of a `newWorkspaceItems` select or search. */
  newWorkspaceOptions: {
    input: NewWorkspaceOptionsInput
    result: NewWorkspaceOptionsResult
  }
  /** The draft patch for a value chosen in a `newWorkspaceItems` field. */
  newWorkspaceApply: {
    input: NewWorkspaceApplyInput
    result: NewWorkspaceApplyResult
  }
  /** The current usage of a `usageSources` entry. */
  usageReport: { input: UsageReportInput; result: UsageReportResult }
}

/** A `contrib/request` kind. */
export type ContribKind = keyof ContribKinds

/** What a mount point handler is told besides the request's input. */
export interface ContribContext<
  K extends ContribKind = ContribKind,
> extends RequestContext {
  /** The kind of request. */
  readonly kind: K
  /**
   * The contribution's `id` in the manifest (for `attachmentSearch` and
   * `attachmentResolve` the attachment source's, for `newWorkspaceOptions`
   * and `newWorkspaceApply` the form item's).
   */
  readonly id: string
}

/**
 * Answers one kind of `contrib/request` for one contribution. The result
 * goes back to Codeg, which checks it against the kind's schema; throwing
 * fails that one request (Codeg shows nothing partial).
 */
export type ContribHandler<K extends ContribKind> = (
  input: ContribKinds[K]["input"],
  context: ContribContext<K>
) => ContribKinds[K]["result"] | Promise<ContribKinds[K]["result"]>

/**
 * The host API a settings migration may use: in `migrate` mode Codeg serves
 * only `log` and `settings/get`.
 */
export interface MigrateCodeg {
  /** `codeg.log`: writes to the extension's log. */
  readonly log: Logger
  /** `codeg.settings.get`: reads the settings (secret settings left out). */
  readonly settings: Pick<SettingsApi, "get">
}

/** What a settings migration is told besides the migration's params. */
export interface MigrateContext extends RequestContext {
  /** The host methods allowed while migrating: `log` and `settings.get`. */
  readonly codeg: MigrateCodeg
}

/**
 * Migrates settings written under an older settings version
 * (`contributes.settings.migrate: true`). Runs in a process started only for
 * this: the only host methods it may call are `log` and `settings/get`
 * (`context.codeg`), and secret settings are neither given nor may be
 * returned.
 */
export type SettingsMigrator = (
  params: SettingsMigrateParams,
  context: MigrateContext
) => SettingsMigrateResult["value"] | Promise<SettingsMigrateResult["value"]>

// ---------------------------------------------------------------------------
// The `codeg` object's own namespaces
// ---------------------------------------------------------------------------

/** `codeg.hooks` */
export interface HooksNamespace {
  /**
   * Handles a hook. Register during `activate`: Codeg only runs the hooks
   * the extension reported when activation finished, and only those its
   * manifest declares (with the matching `hooks:*` capability). One handler
   * per hook; registering again replaces it.
   */
  on<E extends HookEvent>(event: E, handler: HookHandler<E>): Disposable
}

/** `codeg.events` */
export interface EventsNamespace {
  /**
   * Subscribes to an event. Register during `activate` (see
   * {@link HooksNamespace.on}); the manifest must list the event and hold
   * its `events:*` capability. Several handlers per event are allowed.
   */
  on<E extends EventName>(event: E, handler: EventHandler<E>): Disposable
}

/** `codeg.commands` */
export interface CommandsNamespace {
  /** Handles a command the manifest declares. Register during `activate`. */
  register(id: string, handler: CommandHandler): Disposable
}

/** `codeg.panels` */
export interface PanelsNamespace {
  /**
   * Handles one named request of a panel the manifest declares. Register
   * during `activate`.
   */
  handle(panel: string, name: string, handler: PanelRequestHandler): Disposable
  /** Handles several named requests of a panel at once. */
  handle(panel: string, handlers: PanelRequestHandlers): Disposable
  /**
   * Replaces a declarative panel's spec and/or writes into its state
   * (`ui/panelPost`). The spec, at most 256 KB, replaces the whole one; the
   * state patch maps JSON Pointers to values.
   */
  post(panel: string, update: Omit<PanelPost, "panel">): void
}

/** `codeg.tools` */
export interface ToolsNamespace {
  /** Handles a model tool the manifest declares. Register during `activate`. */
  handle(id: string, handler: ToolHandler): Disposable
}

/** `codeg.contrib` */
export interface ContribNamespace {
  /**
   * Answers Codeg's `contrib/request` of one kind for one contribution the
   * manifest declares, e.g. `contrib.handle("slashCommand", "issue", …)`.
   * One handler per kind and id; registering again replaces it. Codeg does
   * not need these listed in the handshake, so they may also be registered
   * after `activate`; a request with no handler fails with `not_found`.
   */
  handle<K extends ContribKind>(
    kind: K,
    id: string,
    handler: ContribHandler<K>
  ): Disposable
}

/** `codeg.statusBar` */
export interface StatusBarNamespace {
  /**
   * Sets one of the status bar items the manifest declares (`ui/statusBar`).
   * Each call replaces the item's whole state. Called during `activate`, the
   * value is sent with the handshake and shows right away.
   */
  set(id: string, item: Omit<StatusBarItemUpdate, "id">): void
}

/** `codeg.nav` */
export interface NavNamespace {
  /**
   * Sets the count badge of the sidebar row of the panel that declares
   * `nav: {badge: true}` (`ui/navBadge`). `0` hides it. Called during
   * `activate`, the value is sent with the handshake.
   */
  setBadge(panel: string, count: number, tone?: NavBadgeTone): void
}

/** `codeg.settings`: the generated `settings/*` methods plus change events. */
export interface SettingsNamespace extends SettingsApi {
  /** The settings as they were when the process started (`initialize`). */
  readonly initial: Readonly<Record<string, unknown>>
  /** Called with the new values when the user changes the settings. */
  onDidChange(listener: (values: SettingsValues) => void): Disposable
}

/**
 * `codeg.log`: writes to the extension's log, which Codeg keeps (500 lines)
 * and also writes to its own log. Callable with `LogParams`, or by level.
 */
export interface Logger {
  (params: LogParams): void
  error(message: string, data?: unknown): void
  warn(message: string, data?: unknown): void
  info(message: string, data?: unknown): void
  debug(message: string, data?: unknown): void
  trace(message: string, data?: unknown): void
}

/**
 * `codeg.notify`: the generated `notify/*` methods, and callable to send a
 * host notification by name.
 */
export interface NotifyNamespace extends NotifyApi {
  <M extends HostNotificationName>(
    method: M,
    params: HostMethods[M]["params"]
  ): void
}

/** Which extension and activation this process runs. */
export type ExtensionInfo = Readonly<InitializeExtension>

/**
 * The object `activate` receives: the host API by namespace
 * (`codeg.conversations.sendPrompt(…)`, generated from Codeg's method table)
 * and the registration helpers.
 */
export interface Codeg extends HostApi {
  /** The extension, its instance (`dev:` for a linked folder) and activation. */
  readonly extension: ExtensionInfo
  /** The host API version Codeg speaks. */
  readonly api: ApiVersion
  /** Codeg's version. */
  readonly codegVersion: string
  /**
   * Codeg's interface language, e.g. `zh-CN`: the one the process started
   * in, then each one {@link Codeg.onDidChangeLocale} reports.
   */
  readonly locale: string
  /**
   * Called with the new language when Codeg's interface language changes
   * (`locale/changed`), after {@link Codeg.locale} has taken it. Redo what
   * the process wrote in the old one, such as status bar text.
   */
  onDidChangeLocale(listener: (locale: string) => void): Disposable
  /** The platform Codeg's backend runs on. */
  readonly platform: PlatformKey
  /** `normal`, or `migrate` when started only to migrate settings. */
  readonly mode: RunMode
  /** The capabilities the user granted. */
  readonly grantedCapabilities: readonly Capability[]

  readonly hooks: HooksNamespace
  readonly events: EventsNamespace
  readonly commands: CommandsNamespace
  readonly panels: PanelsNamespace
  readonly tools: ToolsNamespace
  readonly contrib: ContribNamespace
  readonly statusBar: StatusBarNamespace
  readonly nav: NavNamespace
  readonly settings: SettingsNamespace
  readonly log: Logger

  /**
   * Whether Codeg offers this host method: it is in Codeg's method table and
   * Codeg's API minor version is at least the method's `since`. Does not
   * check capabilities.
   */
  has(method: HostMethodName | (string & {})): boolean
  /** Calls a host request by name (the namespaced methods call this). */
  call<M extends HostRequestName>(
    method: M,
    params: HostMethods[M]["params"],
    options?: CallOptions
  ): Promise<HostMethods[M]["result"]>
  /**
   * The `notify/*` host methods (`codeg.notify.toast(…)`); also callable to
   * send any host notification by name (`codeg.notify("ui/navBadge", …)`).
   */
  readonly notify: NotifyNamespace
}

// ---------------------------------------------------------------------------
// Defining and running an extension
// ---------------------------------------------------------------------------

/** What an extension's entry module defines. */
export interface ExtensionDefinition {
  /**
   * Called once per process, during the handshake. Register every handler
   * here (also asynchronously, before the returned promise settles): when it
   * returns, the SDK tells Codeg what the process handles. Must finish within
   * the 10 s handshake. Not called in `migrate` mode.
   *
   * Codeg serves host requests only once the handshake is complete: a host
   * request made while `activate` runs is sent then, so start such work
   * without awaiting it here (awaiting it would stall the handshake; after
   * 5 s such requests fail with `invalid_state`). `log` lines are sent once
   * the handshake completes; `statusBar.set` and `nav.setBadge` go out with
   * the handshake as initial values.
   */
  activate(codeg: Codeg): void | Promise<void>
  /**
   * Called when Codeg stops the process (`shutdown`), with 2 s to clean up
   * before the process group is ended.
   */
  deactivate?(): void | Promise<void>
  /** Migrates settings; needed when the manifest says `settings.migrate: true`. */
  migrateSettings?: SettingsMigrator
}

/** An extension, as `defineExtension` returns it: the entry module's default export. */
export interface Extension {
  /** The definition it was made from. */
  readonly definition: ExtensionDefinition
  /**
   * Runs the extension over a transport (stdin/stdout by default); resolves
   * when Codeg ends the process. `defineExtension` calls this by itself when
   * the module runs as an extension process; tests use
   * `@spacering-net/codeg-extension/testing` instead.
   */
  run(options?: RunOptions): Promise<void>
}

/** A JSON-RPC line transport: what {@link Extension.run} reads and writes. */
export interface LineTransport {
  /** Lines as they arrive (without the line break). */
  readonly lines: AsyncIterable<string>
  /** Writes one line (the SDK adds the line break). */
  write(line: string): void | Promise<void>
  /** Closes the transport. */
  close(): void
}

/** Options of {@link Extension.run}. */
export interface RunOptions {
  /** The transport; defaults to the process's stdin and stdout. */
  transport?: LineTransport
  /** Called when a handler fails in a way that cannot be answered. */
  onUnhandledError?: (error: unknown) => void
}

/** The environment variable Codeg sets on every extension process. */
export const EXTENSION_ID_ENV = "CODEG_EXTENSION_ID"
/** The environment variable with the extension's data directory. */
export const EXTENSION_DATA_DIR_ENV = "CODEG_EXTENSION_DATA_DIR"

/**
 * Defines an extension. Use it as the entry module's default export:
 *
 * ```ts
 * import { defineExtension } from "@spacering-net/codeg-extension"
 *
 * export default defineExtension({
 *   activate(codeg) {
 *     codeg.hooks.on("prompt.before", (input) => { … })
 *   },
 * })
 * ```
 *
 * When the module runs as an extension process (Codeg set
 * `CODEG_EXTENSION_ID`), it starts the stdio client on its own; anywhere else
 * (tests, bundling) it only returns the extension.
 */
export function defineExtension(definition: ExtensionDefinition): Extension {
  const extension: Extension = {
    definition,
    run: (options?: RunOptions) => runOverStdio(definition, options),
  }
  if (!startedOnStdio && runsAsExtensionProcess()) {
    startedOnStdio = true
    extension.run().catch((error: unknown) => {
      console.error(error)
      process.exit(1)
    })
  }
  return extension
}

/** Whether one extension already runs on this process's stdin and stdout. */
let startedOnStdio = false

/** Whether Codeg started this process as an extension (`CODEG_EXTENSION_ID`). */
function runsAsExtensionProcess(): boolean {
  if (typeof process === "undefined" || typeof process.env !== "object") {
    return false
  }
  const id = process.env[EXTENSION_ID_ENV]
  return id !== undefined && id !== ""
}

/**
 * The `initialize` params an extension process received, for code that
 * needs them outside `activate`; `undefined` before the handshake.
 */
export function initializeParams(): Readonly<InitializeParams> | undefined {
  return currentInitializeParams()
}
