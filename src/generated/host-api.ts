/* PROVISIONAL: hand-written from the Rust source of codeg-extension
 * (ext-w0, 2026-12-07) and checked against the schemas exported at codeg
 * ext/w0 ed9298dda (type names, fields, required-ness, enum values, method
 * table). It is not json-schema-to-typescript's exact output.
 * `pnpm run sync-schema --repo <codeg> --ref <commit>` replaces this file
 * with what it generates from the method table (`x-codeg-methods` of api.schema.json). Do not
 * edit by hand once it has been generated.
 */

import type { CallOptions } from "../call-options.js"
import type {
  AddTaskNoteParams,
  AgentList,
  Automation,
  AutomationList,
  CancelConversationParams,
  CancelConversationResult,
  CancelTaskParams,
  ChannelMessageParams,
  Conversation,
  ConversationList,
  CreateAutomationParams,
  CreateConversationParams,
  CreateConversationResult,
  CreateTaskParams,
  DeleteResult,
  EmptyResult,
  Folder,
  FolderList,
  GetConversationParams,
  GetFolderParams,
  GetTaskParams,
  GitHead,
  GitHeadParams,
  GitStatusParams,
  GitStatusResult,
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
  SettingsGetParams,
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
  TaskList,
  ToastParams,
  UsageSummary,
  UsageSummaryParams,
} from "./types.js"

/** The `conversations/*` host methods. */
export interface ConversationsApi {
  /** Lists conversations, most recently updated first, a page at a time. (`conversations/list`, needs `conversations:read`) */
  list(
    params?: ListConversationsParams,
    options?: CallOptions
  ): Promise<ConversationList>
  /** Reads one conversation. (`conversations/get`, needs `conversations:read`) */
  get(
    params: GetConversationParams,
    options?: CallOptions
  ): Promise<Conversation>
  /** Reads a conversation's messages, newest page first. (`conversations/messages`, needs `conversations:read`) */
  messages(
    params: ListMessagesParams,
    options?: CallOptions
  ): Promise<MessageList>
  /** Creates a conversation in a workspace folder, without sending anything yet. (`conversations/create`, needs `conversations:write`, not while handling a hook) */
  create(
    params: CreateConversationParams,
    options?: CallOptions
  ): Promise<CreateConversationResult>
  /** Sends a prompt to a conversation's agent, starting its session if needed. (`conversations/sendPrompt`, needs `conversations:write`, not while handling a hook) */
  sendPrompt(
    params: SendPromptParams,
    options?: CallOptions
  ): Promise<SendPromptResult>
  /** Cancels the turn a conversation's agent is running. (`conversations/cancel`, needs `conversations:write`, not while handling a hook) */
  cancel(
    params: CancelConversationParams,
    options?: CallOptions
  ): Promise<CancelConversationResult>
}

/** The `permissions/*` host methods. */
export interface PermissionsApi {
  /** Answers a pending permission request, under the same rules as the permission hook. (`permissions/respond`, needs `permissions:respond`, process only, not while handling a hook) */
  respond(
    params: RespondPermissionParams,
    options?: CallOptions
  ): Promise<RespondPermissionResult>
}

/** The `folders/*` host methods. */
export interface FoldersApi {
  /** Lists the workspace folders open in Codeg. (`folders/list`, needs `folders:read`) */
  list(
    params?: ListFoldersParams,
    options?: CallOptions
  ): Promise<FolderList>
  /** Reads one workspace folder. (`folders/get`, needs `folders:read`) */
  get(
    params: GetFolderParams,
    options?: CallOptions
  ): Promise<Folder>
}

/** The `git/*` host methods. */
export interface GitApi {
  /** Lists the changed and untracked files of a folder's git work tree. (`git/status`, needs `folders:read`) */
  status(
    params: GitStatusParams,
    options?: CallOptions
  ): Promise<GitStatusResult>
  /** Reads a folder's git HEAD: the current branch, or the detached commit. (`git/head`, needs `folders:read`) */
  head(
    params: GitHeadParams,
    options?: CallOptions
  ): Promise<GitHead>
}

/** The `tasks/*` host methods. */
export interface TasksApi {
  /** Lists board tasks, a page at a time. (`tasks/list`, needs `tasks:read`) */
  list(
    params?: ListTasksParams,
    options?: CallOptions
  ): Promise<TaskList>
  /** Reads one board task. (`tasks/get`, needs `tasks:read`) */
  get(
    params: GetTaskParams,
    options?: CallOptions
  ): Promise<Task>
  /** Creates a board task in the to-do column. (`tasks/create`, needs `tasks:write`, not while handling a hook) */
  create(
    params: CreateTaskParams,
    options?: CallOptions
  ): Promise<Task>
  /** Queues a to-do task to run. (`tasks/start`, needs `tasks:write`, not while handling a hook) */
  start(
    params: StartTaskParams,
    options?: CallOptions
  ): Promise<EmptyResult>
  /** Cancels a queued or running task. (`tasks/cancel`, needs `tasks:write`, not while handling a hook) */
  cancel(
    params: CancelTaskParams,
    options?: CallOptions
  ): Promise<EmptyResult>
  /** Adds a note for the next run of a task waiting to run again. (`tasks/addNote`, needs `tasks:write`, not while handling a hook) */
  addNote(
    params: AddTaskNoteParams,
    options?: CallOptions
  ): Promise<EmptyResult>
}

/** The `automations/*` host methods. */
export interface AutomationsApi {
  /** Lists automations. (`automations/list`, needs `automations:read`) */
  list(
    params?: ListAutomationsParams,
    options?: CallOptions
  ): Promise<AutomationList>
  /** Creates an automation that sends a prompt on a schedule or when run by hand. (`automations/create`, needs `automations:write`, not while handling a hook) */
  create(
    params: CreateAutomationParams,
    options?: CallOptions
  ): Promise<Automation>
  /** Runs an automation now, outside its schedule. (`automations/runNow`, needs `automations:write`, not while handling a hook) */
  runNow(
    params: RunAutomationParams,
    options?: CallOptions
  ): Promise<RunAutomationResult>
}

/** The `notify/*` host methods. */
export interface NotifyApi {
  /** Shows a desktop notification (a toast on a server backend). (`notify/system`, needs `notify`) */
  system(
    params: SystemNotificationParams,
    options?: CallOptions
  ): Promise<EmptyResult>
  /** Shows a toast in the Codeg windows. (`notify/toast`, needs `notify`) */
  toast(
    params: ToastParams,
    options?: CallOptions
  ): Promise<EmptyResult>
  /** Sends a message to one of the user's configured IM channels. (`notify/channel`, needs `notify`) */
  channel(
    params: ChannelMessageParams,
    options?: CallOptions
  ): Promise<EmptyResult>
}

/** The `ui/*` host methods. */
export interface UiApi {
  /** Opens one of the extension's panels in the Codeg windows. (`ui/openPanel`) */
  openPanel(
    params: OpenPanelParams,
    options?: CallOptions
  ): Promise<EmptyResult>
  /** Replaces a declarative panel's spec and/or writes into its state. (`ui/panelPost`, process only) */
  panelPost(params: PanelPost): void
  /** Sets one of the extension's status bar items. (`ui/statusBar`, process only) */
  statusBar(params: StatusBarItemUpdate): void
  /** Sets the count badge of the extension's sidebar navigation entry. (`ui/navBadge`, process only) */
  navBadge(params: NavBadgeUpdate): void
}

/** The `storage/*` host methods. */
export interface StorageApi {
  /** Reads a value from the extension's key-value storage. (`storage/get`) */
  get(
    params: StorageGetParams,
    options?: CallOptions
  ): Promise<StorageGetResult>
  /** Writes a value to the extension's key-value storage. (`storage/set`) */
  set(
    params: StorageSetParams,
    options?: CallOptions
  ): Promise<EmptyResult>
  /** Deletes a value from the extension's key-value storage. (`storage/delete`) */
  delete(
    params: StorageDeleteParams,
    options?: CallOptions
  ): Promise<DeleteResult>
  /** Lists the keys of the extension's key-value storage. (`storage/keys`) */
  keys(
    params?: StorageKeysParams,
    options?: CallOptions
  ): Promise<StorageKeysResult>
}

/** The `settings/*` host methods. */
export interface SettingsApi {
  /** Reads the extension's settings, as the user set them in its settings form. (`settings/get`, process only) */
  get(
    params?: SettingsGetParams,
    options?: CallOptions
  ): Promise<SettingsValues>
}

/** The `secrets/*` host methods. */
export interface SecretsApi {
  /** Reads a secret from the extension's secret store. (`secrets/get`, process only) */
  get(
    params: SecretGetParams,
    options?: CallOptions
  ): Promise<SecretGetResult>
  /** Writes a secret to the extension's secret store. (`secrets/set`, process only) */
  set(
    params: SecretSetParams,
    options?: CallOptions
  ): Promise<EmptyResult>
  /** Deletes a secret from the extension's secret store. (`secrets/delete`, process only) */
  delete(
    params: SecretDeleteParams,
    options?: CallOptions
  ): Promise<DeleteResult>
}

/** The `agents/*` host methods. */
export interface AgentsApi {
  /** Lists the agents Codeg can run, with the models it knows for them. (`agents/list`, needs `agents:read`) */
  list(
    params?: ListAgentsParams,
    options?: CallOptions
  ): Promise<AgentList>
}

/** The `usage/*` host methods. */
export interface UsageApi {
  /** Sums the token usage recorded in a time range. (`usage/summary`, needs `usage:read`) */
  summary(
    params: UsageSummaryParams,
    options?: CallOptions
  ): Promise<UsageSummary>
}

/** Every host method, by namespace (`codeg.conversations.sendPrompt(…)`). */
export interface HostApi {
  conversations: ConversationsApi
  permissions: PermissionsApi
  folders: FoldersApi
  git: GitApi
  tasks: TasksApi
  automations: AutomationsApi
  notify: NotifyApi
  ui: UiApi
  storage: StorageApi
  settings: SettingsApi
  secrets: SecretsApi
  agents: AgentsApi
  usage: UsageApi
  /** Writes a line to the extension's log (also kept by Codeg's own log). (`log`, process only) */
  log(params: LogParams): void
}
