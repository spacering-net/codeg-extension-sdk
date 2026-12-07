/* PROVISIONAL: hand-written from the Rust source of codeg-extension
 * (ext-w0, 2026-12-07) and checked against the schemas exported at codeg
 * ext/w0 ed9298dda (type names, fields, required-ness, enum values, method
 * table). It is not json-schema-to-typescript's exact output.
 * `pnpm run sync-schema --repo <codeg> --ref <commit>` replaces this file
 * with what it generates from the `x-codeg-*` sections of the schemas. Do not
 * edit by hand once it has been generated.
 */

import type {
  AddTaskNoteParams,
  AgentList,
  Automation,
  AutomationList,
  AutomationRunFinishedEvent,
  AutomationRunStartedEvent,
  CancelConversationParams,
  CancelConversationResult,
  CancelParams,
  CancelTaskParams,
  Capability,
  ChannelMessageParams,
  CommandInvokeParams,
  ContribRequestParams,
  Conversation,
  ConversationChangedEvent,
  ConversationList,
  CreateAutomationParams,
  CreateConversationParams,
  CreateConversationResult,
  CreateTaskParams,
  DeleteResult,
  EmptyParams,
  EmptyResult,
  ExtensionEvent,
  Folder,
  FolderList,
  FrameContext,
  FrameReadyParams,
  FrameRequestParams,
  FrameResizeParams,
  FrameRevokedParams,
  GetConversationParams,
  GetFolderParams,
  GetTaskParams,
  GitCommittedEvent,
  GitHead,
  GitHeadParams,
  GitPushedEvent,
  GitStatusParams,
  GitStatusResult,
  HookOutput,
  HookPayload,
  HostToolBeforeInput,
  HostToolBeforeOutput,
  InitializeParams,
  InitializeResult,
  ListAgentsParams,
  ListAutomationsParams,
  ListConversationsParams,
  ListFoldersParams,
  ListMessagesParams,
  ListTasksParams,
  LogParams,
  MessageList,
  NavBadgeUpdate,
  OpenPanelParams,
  PanelPost,
  PanelRequestParams,
  PermissionRequestInput,
  PermissionRequestOutput,
  PermissionRequestedEvent,
  PermissionResolvedEvent,
  PromptBeforeInput,
  PromptBeforeOutput,
  RespondPermissionParams,
  RespondPermissionResult,
  RunAutomationParams,
  RunAutomationResult,
  SecretDeleteParams,
  SecretGetParams,
  SecretGetResult,
  SecretSetParams,
  SendPromptParams,
  SendPromptResult,
  SessionErrorEvent,
  SessionEvent,
  SessionOpenInput,
  SessionOpenOutput,
  SettingsGetParams,
  SettingsMigrateParams,
  SettingsMigrateResult,
  SettingsValues,
  StartTaskParams,
  StatusBarItemUpdate,
  StorageDeleteParams,
  StorageGetParams,
  StorageGetResult,
  StorageKeysParams,
  StorageKeysResult,
  StorageSetParams,
  SystemNotificationParams,
  Task,
  TaskChangedEvent,
  TaskList,
  ToastParams,
  ToolCallParams,
  ToolCalledEvent,
  ToolUpdatedEvent,
  TurnCompletedEvent,
  UsageSummary,
  UsageSummaryParams,
} from "./types.js"

/** The host API version this SDK was generated for. */
export const API_VERSION = { major: 1, minor: 0 } as const

/** Where a host method may be called from: the extension's process, or one of its iframe panels. */
export type CallSurface = "process" | "frame"

/** A request (has a result) or a notification (does not). */
export type MethodKind = "request" | "notification"

/** One entry of the host API method table. */
export interface HostMethodSpec {
  readonly name: string
  readonly kind: MethodKind
  readonly summary: string
  /** The capability the extension must hold, or `null` for everyone. */
  readonly capability: Capability | null
  readonly sideEffects: boolean
  /** Whether it may be called while the extension handles a hook. */
  readonly allowedInHook: boolean
  /** Whether it may be called while the extension migrates its settings. */
  readonly allowedInMigration: boolean
  readonly surfaces: readonly CallSurface[]
  /** The API minor version that added it. */
  readonly since: number
  readonly deprecatedSince?: number
}

/** The host API method table, in Codeg's order. */
export const HOST_METHODS = [
  {
    name: "conversations/list",
    kind: "request",
    summary:
      "Lists conversations, most recently updated first, a page at a time.",
    capability: "conversations:read",
    sideEffects: false,
    allowedInHook: true,
    allowedInMigration: false,
    surfaces: ["process", "frame"],
    since: 0,
  },
  {
    name: "conversations/get",
    kind: "request",
    summary:
      "Reads one conversation.",
    capability: "conversations:read",
    sideEffects: false,
    allowedInHook: true,
    allowedInMigration: false,
    surfaces: ["process", "frame"],
    since: 0,
  },
  {
    name: "conversations/messages",
    kind: "request",
    summary:
      "Reads a conversation's messages, newest page first.",
    capability: "conversations:read",
    sideEffects: false,
    allowedInHook: true,
    allowedInMigration: false,
    surfaces: ["process", "frame"],
    since: 0,
  },
  {
    name: "conversations/create",
    kind: "request",
    summary:
      "Creates a conversation in a workspace folder, without sending anything yet.",
    capability: "conversations:write",
    sideEffects: true,
    allowedInHook: false,
    allowedInMigration: false,
    surfaces: ["process", "frame"],
    since: 0,
  },
  {
    name: "conversations/sendPrompt",
    kind: "request",
    summary:
      "Sends a prompt to a conversation's agent, starting its session if needed.",
    capability: "conversations:write",
    sideEffects: true,
    allowedInHook: false,
    allowedInMigration: false,
    surfaces: ["process", "frame"],
    since: 0,
  },
  {
    name: "conversations/cancel",
    kind: "request",
    summary:
      "Cancels the turn a conversation's agent is running.",
    capability: "conversations:write",
    sideEffects: true,
    allowedInHook: false,
    allowedInMigration: false,
    surfaces: ["process", "frame"],
    since: 0,
  },
  {
    name: "permissions/respond",
    kind: "request",
    summary:
      "Answers a pending permission request, under the same rules as the permission hook.",
    capability: "permissions:respond",
    sideEffects: true,
    allowedInHook: false,
    allowedInMigration: false,
    surfaces: ["process"],
    since: 0,
  },
  {
    name: "folders/list",
    kind: "request",
    summary:
      "Lists the workspace folders open in Codeg.",
    capability: "folders:read",
    sideEffects: false,
    allowedInHook: true,
    allowedInMigration: false,
    surfaces: ["process", "frame"],
    since: 0,
  },
  {
    name: "folders/get",
    kind: "request",
    summary:
      "Reads one workspace folder.",
    capability: "folders:read",
    sideEffects: false,
    allowedInHook: true,
    allowedInMigration: false,
    surfaces: ["process", "frame"],
    since: 0,
  },
  {
    name: "git/status",
    kind: "request",
    summary:
      "Lists the changed and untracked files of a folder's git work tree.",
    capability: "folders:read",
    sideEffects: false,
    allowedInHook: true,
    allowedInMigration: false,
    surfaces: ["process", "frame"],
    since: 0,
  },
  {
    name: "git/head",
    kind: "request",
    summary:
      "Reads a folder's git HEAD: the current branch, or the detached commit.",
    capability: "folders:read",
    sideEffects: false,
    allowedInHook: true,
    allowedInMigration: false,
    surfaces: ["process", "frame"],
    since: 0,
  },
  {
    name: "tasks/list",
    kind: "request",
    summary:
      "Lists board tasks, a page at a time.",
    capability: "tasks:read",
    sideEffects: false,
    allowedInHook: true,
    allowedInMigration: false,
    surfaces: ["process", "frame"],
    since: 0,
  },
  {
    name: "tasks/get",
    kind: "request",
    summary:
      "Reads one board task.",
    capability: "tasks:read",
    sideEffects: false,
    allowedInHook: true,
    allowedInMigration: false,
    surfaces: ["process", "frame"],
    since: 0,
  },
  {
    name: "tasks/create",
    kind: "request",
    summary:
      "Creates a board task in the to-do column.",
    capability: "tasks:write",
    sideEffects: true,
    allowedInHook: false,
    allowedInMigration: false,
    surfaces: ["process", "frame"],
    since: 0,
  },
  {
    name: "tasks/start",
    kind: "request",
    summary:
      "Queues a to-do task to run.",
    capability: "tasks:write",
    sideEffects: true,
    allowedInHook: false,
    allowedInMigration: false,
    surfaces: ["process", "frame"],
    since: 0,
  },
  {
    name: "tasks/cancel",
    kind: "request",
    summary:
      "Cancels a queued or running task.",
    capability: "tasks:write",
    sideEffects: true,
    allowedInHook: false,
    allowedInMigration: false,
    surfaces: ["process", "frame"],
    since: 0,
  },
  {
    name: "tasks/addNote",
    kind: "request",
    summary:
      "Adds a note for the next run of a task waiting to run again.",
    capability: "tasks:write",
    sideEffects: true,
    allowedInHook: false,
    allowedInMigration: false,
    surfaces: ["process", "frame"],
    since: 0,
  },
  {
    name: "automations/list",
    kind: "request",
    summary:
      "Lists automations.",
    capability: "automations:read",
    sideEffects: false,
    allowedInHook: true,
    allowedInMigration: false,
    surfaces: ["process", "frame"],
    since: 0,
  },
  {
    name: "automations/create",
    kind: "request",
    summary:
      "Creates an automation that sends a prompt on a schedule or when run by hand.",
    capability: "automations:write",
    sideEffects: true,
    allowedInHook: false,
    allowedInMigration: false,
    surfaces: ["process", "frame"],
    since: 0,
  },
  {
    name: "automations/runNow",
    kind: "request",
    summary:
      "Runs an automation now, outside its schedule.",
    capability: "automations:write",
    sideEffects: true,
    allowedInHook: false,
    allowedInMigration: false,
    surfaces: ["process", "frame"],
    since: 0,
  },
  {
    name: "notify/system",
    kind: "request",
    summary:
      "Shows a desktop notification (a toast on a server backend).",
    capability: "notify",
    sideEffects: true,
    allowedInHook: true,
    allowedInMigration: false,
    surfaces: ["process", "frame"],
    since: 0,
  },
  {
    name: "notify/toast",
    kind: "request",
    summary:
      "Shows a toast in the Codeg windows.",
    capability: "notify",
    sideEffects: true,
    allowedInHook: true,
    allowedInMigration: false,
    surfaces: ["process", "frame"],
    since: 0,
  },
  {
    name: "notify/channel",
    kind: "request",
    summary:
      "Sends a message to one of the user's configured IM channels.",
    capability: "notify",
    sideEffects: true,
    allowedInHook: true,
    allowedInMigration: false,
    surfaces: ["process", "frame"],
    since: 0,
  },
  {
    name: "ui/openPanel",
    kind: "request",
    summary:
      "Opens one of the extension's panels in the Codeg windows.",
    capability: null,
    sideEffects: true,
    allowedInHook: true,
    allowedInMigration: false,
    surfaces: ["process", "frame"],
    since: 0,
  },
  {
    name: "ui/panelPost",
    kind: "notification",
    summary:
      "Replaces a declarative panel's spec and/or writes into its state.",
    capability: null,
    sideEffects: true,
    allowedInHook: true,
    allowedInMigration: false,
    surfaces: ["process"],
    since: 0,
  },
  {
    name: "ui/statusBar",
    kind: "notification",
    summary:
      "Sets one of the extension's status bar items.",
    capability: null,
    sideEffects: true,
    allowedInHook: true,
    allowedInMigration: false,
    surfaces: ["process"],
    since: 0,
  },
  {
    name: "ui/navBadge",
    kind: "notification",
    summary:
      "Sets the count badge of the extension's sidebar navigation entry.",
    capability: null,
    sideEffects: true,
    allowedInHook: true,
    allowedInMigration: false,
    surfaces: ["process"],
    since: 0,
  },
  {
    name: "storage/get",
    kind: "request",
    summary:
      "Reads a value from the extension's key-value storage.",
    capability: null,
    sideEffects: false,
    allowedInHook: true,
    allowedInMigration: false,
    surfaces: ["process", "frame"],
    since: 0,
  },
  {
    name: "storage/set",
    kind: "request",
    summary:
      "Writes a value to the extension's key-value storage.",
    capability: null,
    sideEffects: true,
    allowedInHook: true,
    allowedInMigration: false,
    surfaces: ["process", "frame"],
    since: 0,
  },
  {
    name: "storage/delete",
    kind: "request",
    summary:
      "Deletes a value from the extension's key-value storage.",
    capability: null,
    sideEffects: true,
    allowedInHook: true,
    allowedInMigration: false,
    surfaces: ["process", "frame"],
    since: 0,
  },
  {
    name: "storage/keys",
    kind: "request",
    summary:
      "Lists the keys of the extension's key-value storage.",
    capability: null,
    sideEffects: false,
    allowedInHook: true,
    allowedInMigration: false,
    surfaces: ["process", "frame"],
    since: 0,
  },
  {
    name: "settings/get",
    kind: "request",
    summary:
      "Reads the extension's settings, as the user set them in its settings form.",
    capability: null,
    sideEffects: false,
    allowedInHook: true,
    allowedInMigration: true,
    surfaces: ["process"],
    since: 0,
  },
  {
    name: "secrets/get",
    kind: "request",
    summary:
      "Reads a secret from the extension's secret store.",
    capability: null,
    sideEffects: false,
    allowedInHook: true,
    allowedInMigration: false,
    surfaces: ["process"],
    since: 0,
  },
  {
    name: "secrets/set",
    kind: "request",
    summary:
      "Writes a secret to the extension's secret store.",
    capability: null,
    sideEffects: true,
    allowedInHook: true,
    allowedInMigration: false,
    surfaces: ["process"],
    since: 0,
  },
  {
    name: "secrets/delete",
    kind: "request",
    summary:
      "Deletes a secret from the extension's secret store.",
    capability: null,
    sideEffects: true,
    allowedInHook: true,
    allowedInMigration: false,
    surfaces: ["process"],
    since: 0,
  },
  {
    name: "agents/list",
    kind: "request",
    summary:
      "Lists the agents Codeg can run, with the models it knows for them.",
    capability: "agents:read",
    sideEffects: false,
    allowedInHook: true,
    allowedInMigration: false,
    surfaces: ["process", "frame"],
    since: 0,
  },
  {
    name: "usage/summary",
    kind: "request",
    summary:
      "Sums the token usage recorded in a time range.",
    capability: "usage:read",
    sideEffects: false,
    allowedInHook: true,
    allowedInMigration: false,
    surfaces: ["process", "frame"],
    since: 0,
  },
  {
    name: "log",
    kind: "notification",
    summary:
      "Writes a line to the extension's log (also kept by Codeg's own log).",
    capability: null,
    sideEffects: false,
    allowedInHook: true,
    allowedInMigration: true,
    surfaces: ["process"],
    since: 0,
  },
] as const satisfies readonly HostMethodSpec[]

/** Params and result of every host method, by name. */
export interface HostMethods {
  "conversations/list": {
    kind: "request"
    params: ListConversationsParams
    result: ConversationList
  }
  "conversations/get": {
    kind: "request"
    params: GetConversationParams
    result: Conversation
  }
  "conversations/messages": {
    kind: "request"
    params: ListMessagesParams
    result: MessageList
  }
  "conversations/create": {
    kind: "request"
    params: CreateConversationParams
    result: CreateConversationResult
  }
  "conversations/sendPrompt": {
    kind: "request"
    params: SendPromptParams
    result: SendPromptResult
  }
  "conversations/cancel": {
    kind: "request"
    params: CancelConversationParams
    result: CancelConversationResult
  }
  "permissions/respond": {
    kind: "request"
    params: RespondPermissionParams
    result: RespondPermissionResult
  }
  "folders/list": {
    kind: "request"
    params: ListFoldersParams
    result: FolderList
  }
  "folders/get": {
    kind: "request"
    params: GetFolderParams
    result: Folder
  }
  "git/status": {
    kind: "request"
    params: GitStatusParams
    result: GitStatusResult
  }
  "git/head": {
    kind: "request"
    params: GitHeadParams
    result: GitHead
  }
  "tasks/list": {
    kind: "request"
    params: ListTasksParams
    result: TaskList
  }
  "tasks/get": {
    kind: "request"
    params: GetTaskParams
    result: Task
  }
  "tasks/create": {
    kind: "request"
    params: CreateTaskParams
    result: Task
  }
  "tasks/start": {
    kind: "request"
    params: StartTaskParams
    result: EmptyResult
  }
  "tasks/cancel": {
    kind: "request"
    params: CancelTaskParams
    result: EmptyResult
  }
  "tasks/addNote": {
    kind: "request"
    params: AddTaskNoteParams
    result: EmptyResult
  }
  "automations/list": {
    kind: "request"
    params: ListAutomationsParams
    result: AutomationList
  }
  "automations/create": {
    kind: "request"
    params: CreateAutomationParams
    result: Automation
  }
  "automations/runNow": {
    kind: "request"
    params: RunAutomationParams
    result: RunAutomationResult
  }
  "notify/system": {
    kind: "request"
    params: SystemNotificationParams
    result: EmptyResult
  }
  "notify/toast": {
    kind: "request"
    params: ToastParams
    result: EmptyResult
  }
  "notify/channel": {
    kind: "request"
    params: ChannelMessageParams
    result: EmptyResult
  }
  "ui/openPanel": {
    kind: "request"
    params: OpenPanelParams
    result: EmptyResult
  }
  "ui/panelPost": {
    kind: "notification"
    params: PanelPost
    result: null
  }
  "ui/statusBar": {
    kind: "notification"
    params: StatusBarItemUpdate
    result: null
  }
  "ui/navBadge": {
    kind: "notification"
    params: NavBadgeUpdate
    result: null
  }
  "storage/get": {
    kind: "request"
    params: StorageGetParams
    result: StorageGetResult
  }
  "storage/set": {
    kind: "request"
    params: StorageSetParams
    result: EmptyResult
  }
  "storage/delete": {
    kind: "request"
    params: StorageDeleteParams
    result: DeleteResult
  }
  "storage/keys": {
    kind: "request"
    params: StorageKeysParams
    result: StorageKeysResult
  }
  "settings/get": {
    kind: "request"
    params: SettingsGetParams
    result: SettingsValues
  }
  "secrets/get": {
    kind: "request"
    params: SecretGetParams
    result: SecretGetResult
  }
  "secrets/set": {
    kind: "request"
    params: SecretSetParams
    result: EmptyResult
  }
  "secrets/delete": {
    kind: "request"
    params: SecretDeleteParams
    result: DeleteResult
  }
  "agents/list": {
    kind: "request"
    params: ListAgentsParams
    result: AgentList
  }
  "usage/summary": {
    kind: "request"
    params: UsageSummaryParams
    result: UsageSummary
  }
  "log": {
    kind: "notification"
    params: LogParams
    result: null
  }
}

/** The name of a host method. */
export type HostMethodName = keyof HostMethods

/** The name of a host method that is a request. */
export type HostRequestName = {
  [M in HostMethodName]: HostMethods[M]["kind"] extends "request" ? M : never
}[HostMethodName]

/** The name of a host method that is a notification. */
export type HostNotificationName = Exclude<HostMethodName, HostRequestName>

/** The known error codes and their wire names. */
export const ERROR_CODES = [
  { code: -32700, name: "parse_error" },
  { code: -32600, name: "invalid_request" },
  { code: -32601, name: "method_not_found" },
  { code: -32602, name: "invalid_params" },
  { code: -32603, name: "internal_error" },
  { code: -32001, name: "capability_denied" },
  { code: -32002, name: "not_found" },
  { code: -32003, name: "conflict" },
  { code: -32004, name: "unavailable" },
  { code: -32005, name: "timeout" },
  { code: -32006, name: "rate_limited" },
  { code: -32007, name: "invalid_state" },
] as const

/** The process protocol: JSON-RPC 2.0, one message per line. */
export const PROTOCOL = {
  jsonrpc: "2.0",
  framing: "ndjson",
  /** Largest JSON text of one message, without the line break. */
  maxMessageBytes: 4194304,
} as const

/** Who sends a protocol method. */
export type ProtocolDirection = "hostToExtension" | "extensionToHost" | "both"

/** One of the protocol's own methods (the host API is in {@link HOST_METHODS}). */
export interface ProtocolMethodSpec {
  readonly name: string
  readonly direction: ProtocolDirection
  readonly kind: MethodKind
  readonly summary?: string
  /** How long the host waits for the answer. */
  readonly timeoutMs?: number
}

/** The protocol's own methods. */
export const PROTOCOL_METHODS = [
  { name: "initialize", direction: "hostToExtension", kind: "request", summary: "Starts the handshake: who the extension is, what it was granted, its settings.", timeoutMs: 10000 },
  { name: "initialized", direction: "hostToExtension", kind: "notification", summary: "Ends the handshake; from now on either side may send anything." },
  { name: "hook/run", direction: "hostToExtension", kind: "request", summary: "Asks the extension's handler of a hook; the result is that hook's output.", timeoutMs: 3000 },
  { name: "command/invoke", direction: "hostToExtension", kind: "request", summary: "Runs one of the extension's commands; the result goes back to the caller.", timeoutMs: 30000 },
  { name: "panel/request", direction: "hostToExtension", kind: "request", summary: "Serves a request from one of the extension's panels; the result goes back to the panel.", timeoutMs: 30000 },
  { name: "tool/call", direction: "hostToExtension", kind: "request", summary: "Runs one of the extension's model tools for an agent.", timeoutMs: 30000 },
  { name: "settings/migrate", direction: "hostToExtension", kind: "request", summary: "Migrates settings written under an older settings version (migration runs only).", timeoutMs: 30000 },
  { name: "contrib/request", direction: "hostToExtension", kind: "request", summary: "Serves one of the phase-two UI mount points.", timeoutMs: 30000 },
  { name: "shutdown", direction: "hostToExtension", kind: "request", summary: "Asks the extension to clean up; `exit` follows.", timeoutMs: 2000 },
  { name: "event/deliver", direction: "hostToExtension", kind: "notification", summary: "Delivers an event the extension subscribed to." },
  { name: "settings/changed", direction: "hostToExtension", kind: "notification", summary: "The user changed the extension's settings; carries all of them." },
  { name: "exit", direction: "hostToExtension", kind: "notification", summary: "The process should exit now; stdin closes next." },
  { name: "$/cancelRequest", direction: "both", kind: "notification", summary: "The sender gives up on one of its requests." },
] as const satisfies readonly ProtocolMethodSpec[]

/** Params and result of every protocol method, by name. */
export interface ProtocolMethods {
  "initialize": {
    direction: "hostToExtension"
    kind: "request"
    params: InitializeParams
    result: InitializeResult
  }
  "initialized": {
    direction: "hostToExtension"
    kind: "notification"
    params: EmptyParams
    result: null
  }
  "hook/run": {
    direction: "hostToExtension"
    kind: "request"
    params: HookPayload
    result: HookOutput
  }
  "command/invoke": {
    direction: "hostToExtension"
    kind: "request"
    params: CommandInvokeParams
    result: unknown
  }
  "panel/request": {
    direction: "hostToExtension"
    kind: "request"
    params: PanelRequestParams
    result: unknown
  }
  "tool/call": {
    direction: "hostToExtension"
    kind: "request"
    params: ToolCallParams
    result: unknown
  }
  "settings/migrate": {
    direction: "hostToExtension"
    kind: "request"
    params: SettingsMigrateParams
    result: SettingsMigrateResult
  }
  "contrib/request": {
    direction: "hostToExtension"
    kind: "request"
    params: ContribRequestParams
    result: unknown
  }
  "shutdown": {
    direction: "hostToExtension"
    kind: "request"
    params: EmptyParams
    result: EmptyResult
  }
  "event/deliver": {
    direction: "hostToExtension"
    kind: "notification"
    params: ExtensionEvent
    result: null
  }
  "settings/changed": {
    direction: "hostToExtension"
    kind: "notification"
    params: SettingsValues
    result: null
  }
  "exit": {
    direction: "hostToExtension"
    kind: "notification"
    params: EmptyParams
    result: null
  }
  "$/cancelRequest": {
    direction: "both"
    kind: "notification"
    params: CancelParams
    result: null
  }
}

/** Input, output and capability of every hook, by event. */
export interface HookMap {
  "session.open.before": {
    capability: "hooks:session"
    input: SessionOpenInput
    output: SessionOpenOutput
  }
  "prompt.before": {
    capability: "hooks:prompt"
    input: PromptBeforeInput
    output: PromptBeforeOutput
  }
  "permission.request": {
    capability: "hooks:permission"
    input: PermissionRequestInput
    output: PermissionRequestOutput
  }
  "hostTool.before": {
    capability: "hooks:hostTool"
    input: HostToolBeforeInput
    output: HostToolBeforeOutput
  }
}

/** The hooks and the capability each needs. */
export const HOOKS = [
  { event: "session.open.before", capability: "hooks:session" },
  { event: "prompt.before", capability: "hooks:prompt" },
  { event: "permission.request", capability: "hooks:permission" },
  { event: "hostTool.before", capability: "hooks:hostTool" },
] as const

/** The payload of every event, by name. */
export interface EventMap {
  "session.started": SessionEvent
  "session.closed": SessionEvent
  "session.error": SessionErrorEvent
  "turn.completed": TurnCompletedEvent
  "tool.called": ToolCalledEvent
  "tool.updated": ToolUpdatedEvent
  "permission.requested": PermissionRequestedEvent
  "permission.resolved": PermissionResolvedEvent
  "task.changed": TaskChangedEvent
  "automation.run.started": AutomationRunStartedEvent
  "automation.run.finished": AutomationRunFinishedEvent
  "git.committed": GitCommittedEvent
  "git.pushed": GitPushedEvent
  "conversation.changed": ConversationChangedEvent
}

/** The events and the capability each needs. */
export const EVENTS = [
  { event: "session.started", capability: "events:session" },
  { event: "session.closed", capability: "events:session" },
  { event: "session.error", capability: "events:session" },
  { event: "turn.completed", capability: "events:turn" },
  { event: "tool.called", capability: "events:tool" },
  { event: "tool.updated", capability: "events:tool" },
  { event: "permission.requested", capability: "events:permission" },
  { event: "permission.resolved", capability: "events:permission" },
  { event: "task.changed", capability: "events:task" },
  { event: "automation.run.started", capability: "events:automation" },
  { event: "automation.run.finished", capability: "events:automation" },
  { event: "git.committed", capability: "events:git" },
  { event: "git.pushed", capability: "events:git" },
  { event: "conversation.changed", capability: "events:conversation" },
] as const

/** The iframe bridge's constants. */
export const FRAME = {
  version: 1,
  /** The id of the `<script type="application/json">` holding the bootstrap. */
  bootstrapElementId: "codeg-frame-bootstrap",
  /** The `type` of the hello message the frame posts to its parent. */
  helloType: "codeg-frame-hello",
  /** The largest height (CSS pixels) a frame may ask for. */
  maxHeight: 10000,
} as const

/** Who sends a frame bridge method. */
export type FrameDirection = "hostToFrame" | "frameToHost"

/** Params and result of every frame bridge method, by name. */
export interface FrameMethods {
  "frame/ready": {
    direction: "hostToFrame"
    kind: "notification"
    params: FrameReadyParams
    result: null
  }
  "frame/context": {
    direction: "hostToFrame"
    kind: "notification"
    params: FrameContext
    result: null
  }
  "frame/revoked": {
    direction: "hostToFrame"
    kind: "notification"
    params: FrameRevokedParams
    result: null
  }
  "frame/request": {
    direction: "frameToHost"
    kind: "request"
    params: FrameRequestParams
    result: unknown
  }
  "frame/resize": {
    direction: "frameToHost"
    kind: "notification"
    params: FrameResizeParams
    result: null
  }
}

/** The host methods an iframe panel may call (if the extension holds their capability). */
export const FRAME_HOST_METHODS = [
  "conversations/list",
  "conversations/get",
  "conversations/messages",
  "conversations/create",
  "conversations/sendPrompt",
  "conversations/cancel",
  "folders/list",
  "folders/get",
  "git/status",
  "git/head",
  "tasks/list",
  "tasks/get",
  "tasks/create",
  "tasks/start",
  "tasks/cancel",
  "tasks/addNote",
  "automations/list",
  "automations/create",
  "automations/runNow",
  "notify/system",
  "notify/toast",
  "notify/channel",
  "ui/openPanel",
  "storage/get",
  "storage/set",
  "storage/delete",
  "storage/keys",
  "agents/list",
  "usage/summary",
] as const

/** The name of a host method an iframe panel may call. */
export type FrameHostMethodName = (typeof FRAME_HOST_METHODS)[number]
