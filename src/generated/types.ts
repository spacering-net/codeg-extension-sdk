/* PROVISIONAL: hand-written from the Rust source of codeg-extension
 * (ext-w0, 2026-12-07) and checked against the schemas exported at codeg
 * ext/w0 ed9298dda (type names, fields, required-ness, enum values, method
 * table). It is not json-schema-to-typescript's exact output.
 * `pnpm run sync-schema --repo <codeg> --ref <commit>` replaces this file with
 * the output of json-schema-to-typescript over manifest.schema.json,
 * api.schema.json, protocol.schema.json and frame.schema.json (their `$defs`
 * merged). Do not edit by hand once it has been generated.
 *
 * Wire conventions: camelCase fields, ids are strings, times are Unix epoch
 * milliseconds. Within API major version 1 fields and enum values are only
 * added: ignore unknown fields, treat unknown enum values as "other".
 */

// ---- capability.rs ----

/** A capability an extension declares in its manifest and the user grants. */
export type Capability =
  | "conversations:read"
  | "conversations:write"
  | "permissions:respond"
  | "folders:read"
  | "tasks:read"
  | "tasks:write"
  | "automations:read"
  | "automations:write"
  | "notify"
  | "agents:read"
  | "usage:read"
  | "hooks:session"
  | "hooks:prompt"
  | "hooks:permission"
  | "hooks:hostTool"
  | "events:session"
  | "events:turn"
  | "events:tool"
  | "events:permission"
  | "events:task"
  | "events:automation"
  | "events:git"
  | "events:conversation"

/** A hook an extension can run in (needs the matching `hooks:*` capability). */
export type HookEvent =
  | "session.open.before"
  | "prompt.before"
  | "permission.request"
  | "hostTool.before"

/** An event an extension can subscribe to (needs the matching `events:*` capability). */
export type EventName =
  | "session.started"
  | "session.closed"
  | "session.error"
  | "turn.completed"
  | "tool.called"
  | "tool.updated"
  | "permission.requested"
  | "permission.resolved"
  | "task.changed"
  | "automation.run.started"
  | "automation.run.finished"
  | "git.committed"
  | "git.pushed"
  | "conversation.changed"

// ---- ids.rs ----

/** Extension id `<publisher>.<name>`: two segments of lowercase letters, digits and hyphens. */
export type ExtensionId = string

/**
 * Which copy of an extension: `<publisher>.<name>` for the installed one,
 * `dev:<publisher>.<name>` for a linked development folder.
 */
export type InstanceId = string

/** Opaque id of one enablement of an extension; a new one is minted on every enable, reload and update. */
export type ActivationId = string

// ---- text.rs ----

/**
 * Text by locale, e.g. `{"en": "Board", "zh-CN": "看板"}`. Shown in the current language, else
 * `en`, else the first entry.
 */
export interface LocalizedText {
  [k: string]: string
}

// ---- error.rs ----

/**
 * A JSON-RPC error object. `code`: standard -32700 parse_error, -32600 invalid_request,
 * -32601 method_not_found, -32602 invalid_params, -32603 internal_error; Codeg -32001
 * capability_denied, -32002 not_found, -32003 conflict, -32004 unavailable, -32005 timeout,
 * -32006 rate_limited, -32007 invalid_state. Treat any other code as a plain failure.
 */
export interface ExtError {
  code: number
  message: string
  data?: unknown
}

// ---- manifest/mod.rs ----

/** The extension manifest, `codeg-extension.json`. */
export interface Manifest {
  /** Manifest format. This Codeg reads `1`. */
  format: number
  /** The extension's identity, `<publisher>.<name>`. */
  id: ExtensionId
  /** The package version (SemVer 2.0). */
  version: PackageVersion
  /** The Codeg versions this extension works with, e.g. `>=0.53.0`. */
  codeg: VersionRange
  /** The host API major version the extension is written against. This Codeg serves `1`. */
  api: number
  /** Display name. */
  title: LocalizedText
  /** One-line description. */
  description?: LocalizedText | null
  /** An image in the package (`media/icon.png`) or a Lucide icon name. */
  icon?: IconRef | null
  /** The extension's own process. Without it the extension is declarative. */
  runtime?: RuntimeSpec | null
  /** What the extension may do through Codeg (a set: no duplicates). */
  capabilities?: Capability[]
  /** What the extension adds to Codeg. */
  contributes?: Contributes
  /** Other Harness items to suggest after installing (never installed automatically). */
  recommends?: Recommendation[]
}

/** A suggested Harness item: `{ "ref": "<publisher>/<name>" }`. */
export interface Recommendation {
  /** The item's Harness reference, `<publisher>/<name>`. */
  ref: string
}

/**
 * The extension's own process: a Node.js entry, or one native binary per platform.
 *
 * Exactly one shape is accepted: `{ node, main }` (both required together) or `{ binary }`
 * (at least one platform). The schema is that of the Rust `RuntimeSpecWire`.
 */
export interface RuntimeSpec {
  /** Node.js: the required versions, e.g. `>=20`. Comes with `main`. */
  node?: VersionRange | null
  /** Node.js: the bundled entry script, e.g. `dist/index.js`. */
  main?: PackagePath | null
  /** Native: the executable for each platform. */
  binary?: {
    "darwin-aarch64"?: PackagePath
    "darwin-x86_64"?: PackagePath
    "linux-aarch64"?: PackagePath
    "linux-x86_64"?: PackagePath
    "windows-aarch64"?: PackagePath
    "windows-x86_64"?: PackagePath
  } | null
}

/** A semantic version (SemVer 2.0), e.g. `1.2.0` or `2.0.0-beta.1`. */
export type PackageVersion = string

/**
 * A version requirement such as `>=0.53.0` or `>=1.2, <2`: comparators joined by commas
 * (Cargo flavor; npm `||` and hyphen ranges are not supported). Non-empty.
 */
export type VersionRange = string

/**
 * A file in the package: a relative path with `/` separators, no `.` or `..` segments, usable
 * as a file name on every platform (1 to 1024 characters).
 */
export type PackagePath = string

/**
 * Id of a contribution, unique within its kind in this manifest.
 * Pattern `^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$`.
 */
export type ContributionId = string

/**
 * An image file in the package (`media/icon.png`; png, jpg, jpeg, webp, gif or svg) or a Lucide
 * icon name (`layout-dashboard`). A value containing `/` or `.` is a file.
 */
export type IconRef = string

// ---- manifest/contributes.rs ----

/** Everything an extension contributes. Every key is optional. */
export interface Contributes {
  /** Settings, with a form generated from their schema. */
  settings?: SettingsSchema | null
  /** Methods of the extension's process offered to agents as tools. Needs `runtime`. */
  tools?: ToolContribution[]
  /** Commands for the command palette, optionally with a shortcut. Needs `runtime`. */
  commands?: CommandContribution[]
  /** Panels in the workspace side bar and as full pages. */
  panels?: PanelContribution[]
  /** Status bar items (at most 3). Needs `runtime`. */
  statusBar?: StatusBarContribution[]
  /** Hooks the extension handles. Each needs its `hooks:*` capability and `runtime`. */
  hooks?: HookContribution[]
  /** Events the extension subscribes to. Each needs its `events:*` capability and `runtime`. */
  events?: EventName[]
  /** MCP servers in the package, offered to agents. */
  mcp?: McpServerContribution[]
  /** Agents, in the ACP registry's entry format. */
  agents?: AgentContribution[]
  /** Interface themes. */
  themes?: ThemeContribution[]
  /** Terminal color schemes. */
  terminalThemes?: TerminalThemeContribution[]
  /** Quick messages for the message input. */
  quickMessages?: QuickMessageContribution[]
  /** Templates in the automation template gallery. */
  automationTemplates?: AutomationTemplateContribution[]
}

/** The extension's settings: a versioned list of fields. */
export interface SettingsSchema {
  /**
   * Version of the settings' shape, a positive integer. Raise it when stored settings would
   * no longer fit.
   */
  version: number
  /**
   * Whether the process migrates settings from an older `version` (`settings/migrate`) when
   * they no longer validate.
   */
  migrate?: boolean
  /** The fields, in the order the form shows them. */
  fields?: SettingField[]
}

/** The type of a setting's value. */
export type SettingType = "string" | "number" | "integer" | "boolean"

/** One setting. */
export interface SettingField {
  /** The setting's key: 1 to 128 of `A-Z a-z 0-9 _ . -`. */
  key: SettingKey
  /** The value's type. */
  type: SettingType
  /** Label in the form. */
  title: LocalizedText
  /** Help text under the field. */
  description?: LocalizedText | null
  /** Placeholder of an empty input. */
  placeholder?: LocalizedText | null
  /** The value when none is stored. Not allowed on secret fields. */
  default?: unknown
  /** The only values allowed, shown as a choice. */
  enum?: unknown[] | null
  /** Labels for the `enum` values, one per value, same order. */
  enumTitles?: LocalizedText[] | null
  /**
   * A secret string: stored in the system keychain (or an owner-only file on a server), never
   * shown again, never migrated, never given to the process in migrate mode.
   */
  secret?: boolean
  /** A string edited in a multi-line box. */
  multiline?: boolean
  /** The extension cannot run until this setting has a value. */
  required?: boolean
  /** Smallest allowed number (number and integer fields). */
  min?: number | null
  /** Largest allowed number (number and integer fields). */
  max?: number | null
}

/** A method of the extension's process offered to agents as a tool. */
export interface ToolContribution {
  /** Tool id, unique in this extension. The agent sees `ext_<name>__<id>`. */
  id: ContributionId
  /** What the tool does, written for the model. */
  description: LocalizedText
  /** JSON Schema of the input: an object schema (`"type": "object"`). */
  input: unknown
  /** JSON Schema of the structured output: an object schema. */
  output?: unknown
}

/**
 * A command the user runs from the command palette or a shortcut; the extension's process
 * handles it.
 */
export interface CommandContribution {
  /** Command id, unique in this extension. */
  id: ContributionId
  /** Name in the command palette. */
  title: LocalizedText
  /** Keyboard shortcut, e.g. `Mod+Shift+L`. Codeg's own shortcuts win a conflict. */
  keybinding?: Keybinding | null
}

/** Where a panel can appear. */
export type PanelPlacement = "workspace" | "page"

/** How a panel is drawn. */
export type PanelUi = "declarative" | "frame"

/** A row in the sidebar's navigation block that opens the panel's page. */
export interface PanelNav {
  /** Whether the process may show a count badge on the row (`ui/navBadge`). Needs `runtime`. */
  badge?: boolean
}

/** A panel. */
export interface PanelContribution {
  /** Panel id, unique in this extension. */
  id: ContributionId
  /** Tab and page title. */
  title: LocalizedText
  /** Tab and navigation icon. */
  icon?: IconRef | null
  /** Where the panel can appear: `workspace`, `page`, or both. */
  placements: PanelPlacement[]
  /**
   * Adds a sidebar navigation row for the page. Needs the `page` placement; at most one panel
   * per extension.
   */
  nav?: PanelNav | null
  /** How the panel is drawn. */
  ui: PanelUi
  /**
   * The panel's file: a json-render spec (`.json`) for `declarative`, an HTML file under `ui/`
   * for `frame`. A declarative panel without one gets its spec from the process.
   */
  entry?: PackagePath | null
}

/** Which side of the status bar an item sits on (default `right`). */
export type StatusBarAlignment = "left" | "right"

/**
 * A status bar item; the process sets its text, icon, tone, tooltip and command with
 * `ui/statusBar`.
 */
export interface StatusBarContribution {
  /** Item id, unique in this extension. */
  id: ContributionId
  /** Which side it sits on. Default `right`. */
  alignment?: StatusBarAlignment
}

/**
 * What happens when the extension's hook fails, times out or answers something invalid
 * (default `pass`).
 */
export type HookOnError = "pass" | "deny"

/** A hook the extension handles. */
export interface HookContribution {
  /** Which hook. */
  event: HookEvent
  /** What a failure means: `pass` (default) or `deny`. */
  onError?: HookOnError
  /** Time limit in milliseconds, at most 10000. Default 3000. */
  timeoutMs?: number | null
}

/**
 * `node` to run a script with Codeg's Node.js (put the script in `args`), or the path of an
 * executable in the package.
 */
export type McpCommand = string

/** `"all"` (the default), or the wire ids of the agents that get this server. */
export type McpAgents = "all" | string[]

/** An MCP server in the package. */
export interface McpServerContribution {
  /** Server id, unique in this extension. */
  id: ContributionId
  /** `node`, or an executable in the package. */
  command: McpCommand
  /**
   * Arguments, passed as written. The working directory is the installed package's root, so a
   * relative path like `mcp/server.js` names a package file.
   */
  args?: string[]
  /**
   * Environment variables. A value may contain `${setting:<key>}`, which is replaced by that
   * setting's value (secrets included).
   */
  env?: { [k: string]: string }
  /** Which agents get the server. Default `"all"`. */
  agents?: McpAgents
}

/** An agent, in the ACP registry's entry format, with exactly one distribution. */
export interface AgentContribution {
  /**
   * Agent id, unique in this extension: letters, digits, `.`, `_`, `-`, not starting with `.`.
   * Codeg names the agent `ext~<extension id>~<id>`, at most 64 characters in all.
   */
  id: string
  /** Display name. */
  name: string
  /** Version label for display. What runs is pinned by `distribution`. */
  version?: string | null
  /** One-line description. */
  description?: string | null
  /** An image in the package or a Lucide icon name. */
  icon?: IconRef | null
  /** Source repository URL (registry metadata, display only). */
  repository?: string | null
  /** Website URL (registry metadata, display only). */
  website?: string | null
  /** Authors (registry metadata, display only). */
  authors?: string[]
  /** License (registry metadata, display only). */
  license?: string | null
  /** How the agent is obtained and started. */
  distribution: AgentDistribution
}

/** How an agent is obtained: exactly one of `npx`, `uvx`, `binary`, `bundled`. */
export type AgentDistribution =
  | {
      /** An npm package at an exact version, run by its `bin` entry. */
      npx: NpxDistribution
    }
  | {
      /** A Python package at an exact version, run with uv. */
      uvx: UvxDistribution
    }
  | {
      /** A downloaded archive per platform, checked against its SHA-256. */
      binary: {
        "darwin-aarch64"?: BinaryArtifact
        "darwin-x86_64"?: BinaryArtifact
        "linux-aarch64"?: BinaryArtifact
        "linux-x86_64"?: BinaryArtifact
        "windows-aarch64"?: BinaryArtifact
        "windows-x86_64"?: BinaryArtifact
      }
    }
  | {
      /** Files in this package. */
      bundled: BundledDistribution
    }

/** `distribution.npx`. */
export interface NpxDistribution {
  /**
   * The package with an exact version: `@scope/adapter@1.2.3`. Ranges, dist-tags and git
   * addresses are refused.
   */
  package: string
  /** Arguments after the command. */
  args?: string[]
  /** Environment variables. */
  env?: { [k: string]: string }
  /** Which of the package's `bin` entries to run, when it has several. */
  cmd?: string | null
}

/** `distribution.uvx`. */
export interface UvxDistribution {
  /** The package with an exact version: `fast-agent-acp==0.9.24`. */
  package: string
  /** Arguments after the command. */
  args?: string[]
  /** Environment variables. */
  env?: { [k: string]: string }
  /** Which of the package's console scripts to run. */
  cmd?: string | null
}

/** One platform's archive of `distribution.binary`. */
export interface BinaryArtifact {
  /** Download URL of the archive. Also accepted on read as `url` (serde alias). */
  archive: string
  /**
   * SHA-256 of the archive, 64 hex digits. Required: the download is checked before it is
   * unpacked, and a cached copy before it is reused.
   */
  sha256: string
  /** The executable inside the archive, e.g. `./agent`. */
  cmd: string
  /** Arguments after the command. */
  args?: string[]
  /** Environment variables. */
  env?: { [k: string]: string }
}

/** `distribution.bundled`: the agent ships in this package. Exactly one of `node` and `binary`. */
export interface BundledDistribution {
  /** A script in the package, run with the Node.js Codeg found. */
  node?: PackagePath | null
  /** An executable in the package for each platform. */
  binary?: {
    "darwin-aarch64"?: PackagePath
    "darwin-x86_64"?: PackagePath
    "linux-aarch64"?: PackagePath
    "linux-x86_64"?: PackagePath
    "windows-aarch64"?: PackagePath
    "windows-x86_64"?: PackagePath
  }
  /** Arguments after the command. */
  args?: string[]
  /** Environment variables. */
  env?: { [k: string]: string }
}

/** A quick message for the message input. */
export interface QuickMessageContribution {
  /** Id, unique in this extension. */
  id: ContributionId
  /** Name in the list. */
  title: LocalizedText
  /** The text put into the input. */
  content: string
}

/** How an automation starts (templates and the `automations/*` host API). */
export type AutomationTrigger = "schedule" | "manual"

/** Where an automation runs (templates and the `automations/*` host API); default `worktree`. */
export type AutomationIsolation = "worktree" | "shared"

/**
 * A template in the automation gallery: opens the automation editor prefilled, never saves by
 * itself.
 */
export interface AutomationTemplateContribution {
  /** Id, unique in this extension. */
  id: ContributionId
  /** Name in the gallery. */
  title: LocalizedText
  /** What the automation does. */
  description?: LocalizedText | null
  /** An image in the package or a Lucide icon name. */
  icon?: IconRef | null
  /** The prompt the automation sends. */
  prompt: string
  /** How it starts. */
  trigger: AutomationTrigger
  /** Five-field cron expression; required for `schedule`. */
  cron?: string | null
  /** Where it runs: `worktree` (default) or `shared`. */
  isolation?: AutomationIsolation
}

// ---- manifest/theme.rs ----

/**
 * Theme token values. `radius` is a length like `0.625rem`; every other token is a color:
 * #rgb, #rrggbb, #rrggbbaa, or rgb(), hsl(), oklch() holding only numbers, %, deg, spaces and /.
 *
 * Keys (schema `propertyNames`): primary, primary-foreground, background, foreground, accent,
 * border, sidebar, radius, card, card-foreground, popover, popover-foreground, secondary,
 * secondary-foreground, muted, muted-foreground, accent-foreground, destructive, input, ring,
 * chart-1 … chart-5, sidebar-foreground, sidebar-primary, sidebar-primary-foreground,
 * sidebar-accent, sidebar-accent-foreground, sidebar-border, sidebar-ring.
 * Values are 1 to 64 characters.
 */
export interface ThemeTokens {
  [k: string]: string
}

/**
 * xterm theme colors as hex: #rgb, #rrggbb or #rrggbbaa.
 *
 * Keys (schema `propertyNames`): foreground, background, cursor, cursorAccent,
 * selectionBackground, selectionForeground, selectionInactiveBackground,
 * scrollbarSliderBackground, scrollbarSliderHoverBackground, scrollbarSliderActiveBackground,
 * overviewRulerBorder, black, red, green, yellow, blue, magenta, cyan, white, brightBlack,
 * brightRed, brightGreen, brightYellow, brightBlue, brightMagenta, brightCyan, brightWhite.
 */
export interface TerminalColors {
  [k: string]: string
}

/** An interface theme: token values for light mode, dark mode, or both. */
export interface ThemeContribution {
  /** Theme id, unique in this extension. */
  id: ContributionId
  /** Name in the theme picker. */
  title: LocalizedText
  /** Values in light mode. */
  light?: ThemeTokens
  /** Values in dark mode. */
  dark?: ThemeTokens
}

/** A terminal color scheme for light mode, dark mode, or both. */
export interface TerminalThemeContribution {
  /** Scheme id, unique in this extension. */
  id: ContributionId
  /** Name in the terminal color setting. */
  title: LocalizedText
  /** Colors in light mode. */
  light?: TerminalColors
  /** Colors in dark mode. */
  dark?: TerminalColors
}

// ---- manifest/keybinding.rs ----

/**
 * A keyboard shortcut such as `Mod+Shift+L`: modifiers (`Mod`, `Alt`, `Shift`) and one key
 * joined by `+`. `Mod` is ⌘ on macOS and Ctrl elsewhere; Mod or Alt is required.
 */
export type Keybinding = string

// ---- platform_key.rs ----

/** Operating system and CPU, in the ACP registry's spelling. */
export type PlatformKey =
  | "darwin-aarch64"
  | "darwin-x86_64"
  | "linux-aarch64"
  | "linux-x86_64"
  | "windows-aarch64"
  | "windows-x86_64"

// ---- settings.rs ----

/**
 * A setting or secret key: 1 to 128 letters, digits, `_`, `.` or `-`.
 * Pattern `^[A-Za-z0-9_.-]{1,128}$`.
 */
export type SettingKey = string

// ---- api/mod.rs ----

/** A host API version: major and minor. */
export interface ApiVersion {
  /** Major version; changes only with breaking changes. */
  major: number
  /** Minor version; grows as methods and fields are added. */
  minor: number
}

/** No parameters: send `{}`, or leave `params` out. */
export interface EmptyParams {}

/** Success, with nothing more to say: `{}`. */
export interface EmptyResult {}

/** Whether a delete found something to delete. */
export interface DeleteResult {
  /** `true` when the entry existed and is gone now; `false` when there was nothing to delete. */
  deleted: boolean
}

/** Token counts of one model call or one turn, as the agent reported them. */
export interface TokenUsage {
  /** Input tokens. */
  inputTokens: number
  /** Output tokens. */
  outputTokens: number
  /** Input tokens written to the prompt cache. */
  cacheCreationTokens: number
  /** Input tokens read from the prompt cache. */
  cacheReadTokens: number
}

// ---- api/agents.rs ----

/** Params of `agents/list`. */
export interface ListAgentsParams {
  /** Also list agents the user disabled (default: no). */
  includeDisabled?: boolean
}

/** Result of `agents/list`. */
export interface AgentList {
  /** The agents, in the order the user arranged them. */
  agents: AgentSummary[]
}

/** An agent Codeg can run. */
export interface AgentSummary {
  /** The agent's id, as `conversations/create` takes it: `claude_code`, `codex`, … or `custom:<id>`. */
  agent: string
  /** Its display name. */
  name: string
  /** Whether it is installed and can be started now. */
  available: boolean
  /** Whether the user has it enabled. */
  enabled: boolean
  /** The installed version, when known. */
  version?: string | null
  /** For an agent an extension provides, that extension. */
  extension?: InstanceId | null
  /** The models Codeg knows the agent offers (from its sessions so far); empty when none seen yet. */
  models: AgentModel[]
}

/** A model an agent offers. */
export interface AgentModel {
  /** The model's id, as `conversations/create` takes it. */
  id: string
  /** Its display name. */
  name: string
}

// ---- api/automations.rs ----

/** Params of `automations/list`. No filters yet: send `{}`. */
export interface ListAutomationsParams {}

/** Result of `automations/list`. */
export interface AutomationList {
  /** The automations. */
  automations: Automation[]
}

/** An automation. */
export interface Automation {
  /** The automation's id. */
  id: string
  /** Its name. */
  name: string
  /** Whether its schedule is active. */
  enabled: boolean
  /** How it is triggered. */
  trigger: AutomationTrigger
  /** Its cron expression (trigger `schedule`). */
  cron?: string | null
  /** The IANA time zone its cron expression is read in. */
  timezone: string
  /** When it runs next (Unix epoch milliseconds), when scheduled. */
  nextRunAt?: number | null
  /** The agent each run uses. */
  agent: string
  /** The workspace folder each run works in. */
  folderId?: string | null
  /** Whether each run gets its own git worktree. */
  isolation: AutomationIsolation
  /** The branch runs start from, when set. */
  branch?: string | null
  /** When it last ran (Unix epoch milliseconds). */
  lastRunAt?: number | null
  /** How its last run ended, or `running`. */
  lastRunStatus?: AutomationRunStatus | null
  /** The conversation of its last run. */
  lastRunConversationId?: string | null
  /** When it was created (Unix epoch milliseconds). */
  createdAt: number
  /** When it last changed (Unix epoch milliseconds). */
  updatedAt: number
}

/** How an automation run stands or ended. */
export type AutomationRunStatus = "running" | "succeeded" | "failed" | "cancelled" | "skipped"

/** Params of `automations/create`. */
export interface CreateAutomationParams {
  /** Its name. */
  name: string
  /** The prompt each run sends. */
  prompt: string
  /** The agent each run uses. */
  agent: string
  /** The workspace folder each run works in. */
  folderId?: string | null
  /** Run on this schedule; omitted = run only by hand. */
  schedule?: AutomationSchedule | null
  /**
   * Where runs work; omitted = `worktree`, a fresh git worktree per run (the folder must be a git
   * repository; use `shared` otherwise).
   */
  isolation?: AutomationIsolation | null
  /** The branch runs start from; omitted = the folder's current branch. */
  branch?: string | null
  /** Whether the schedule starts active; omitted = `true`. */
  enabled?: boolean | null
  /** The model, as the agent names it; omitted = the default. */
  model?: string | null
  /** The agent mode; omitted = the default. */
  mode?: string | null
}

/** When a scheduled automation runs. */
export interface AutomationSchedule {
  /** A five-field cron expression, e.g. `0 9 * * 1-5`. */
  cron: string
  /** The IANA time zone it is read in; omitted = the backend's. */
  timezone?: string | null
}

/** Params of `automations/runNow`. */
export interface RunAutomationParams {
  /** The automation's id. */
  id: string
}

/** Result of `automations/runNow`: the run started. */
export interface RunAutomationResult {
  /** The run's id, as `automation.run.started` and `automation.run.finished` report it. */
  runId: string
}

// ---- api/conversations.rs ----

/** Params of `conversations/list`. */
export interface ListConversationsParams {
  /** Only conversations of this workspace folder. */
  folderId?: string | null
  /** Page size, 1 to 200 (default 50). */
  limit?: number | null
  /** The `nextCursor` of the previous page; omit for the first page. */
  cursor?: string | null
}

/** One page of `conversations/list`. */
export interface ConversationList {
  /** The conversations, most recently updated first. */
  conversations: Conversation[]
  /** Pass it as `cursor` for the next page; absent on the last page. */
  nextCursor?: string | null
}

/** Params of `conversations/get`. */
export interface GetConversationParams {
  /** The conversation's id. */
  id: string
}

/** A conversation: one session with one agent, in one workspace folder. */
export interface Conversation {
  /** The conversation's id. */
  id: string
  /** The workspace folder it belongs to. */
  folderId: string
  /** Its title, once it has one. */
  title?: string | null
  /** The agent's id: `claude_code`, `codex`, … or `custom:<id>` for custom and extension agents. */
  agent: string
  /** Where it stands. */
  status: ConversationStatus
  /** What kind of conversation it is. */
  kind: ConversationKind
  /** The model it last ran with, when known. */
  model?: string | null
  /** The git branch it started on, when the folder is a repository. */
  gitBranch?: string | null
  /** How many messages it has. */
  messageCount: number
  /**
   * The conversation it is nested under (a delegated sub-session, or a question asked about
   * another conversation).
   */
  parentId?: string | null
  /** When it was created (Unix epoch milliseconds). */
  createdAt: number
  /** When it last changed (Unix epoch milliseconds). */
  updatedAt: number
}

/** Where a conversation stands. */
export type ConversationStatus = "inProgress" | "pendingReview" | "completed" | "cancelled"

/** What kind of conversation it is. */
export type ConversationKind =
  | "regular"
  | "chat"
  | "delegate"
  | "personal"
  | "ask"
  | "check"
  | "loop"

/** Params of `conversations/messages`. */
export interface ListMessagesParams {
  /** The conversation's id. */
  id: string
  /** Page size, 1 to 200 (default 50). */
  limit?: number | null
  /** The `nextCursor` of the previous page; omit for the newest page. */
  cursor?: string | null
}

/**
 * One page of `conversations/messages`. Without a cursor the page holds the newest messages; each
 * `nextCursor` reaches further back. The host may return fewer than `limit` messages to stay under
 * the 4 MB message limit.
 */
export interface MessageList {
  /** The messages, oldest first. */
  messages: ConversationMessage[]
  /** Pass it as `cursor` for the older messages; absent when there are no older ones. */
  nextCursor?: string | null
}

/** One message (a turn) of a conversation. */
export interface ConversationMessage {
  /** The message's id within the conversation. */
  id: string
  /** Who it is from. */
  role: MessageRole
  /** When it started (Unix epoch milliseconds). */
  timestamp: number
  /** When it finished, when known (Unix epoch milliseconds). */
  completedAt?: number | null
  /** The model that wrote it (assistant messages). */
  model?: string | null
  /** Its token usage, when the agent reported it. */
  usage?: TokenUsage | null
  /** How long it took to generate, in milliseconds, when known. */
  durationMs?: number | null
  /** Its text blocks joined with a blank line: the quickest way to read what was said. */
  text: string
  /** Its content, block by block. */
  blocks: MessageBlock[]
}

/** Who a message is from. */
export type MessageRole = "user" | "assistant" | "system"

/** One block of a message. */
export type MessageBlock =
  | {
      kind: "text"
      /** The text. */
      text: string
    }
  | {
      kind: "thinking"
      /** The reasoning text. */
      text: string
    }
  | {
      /** An image. Its bytes are not included. */
      kind: "image"
      /** The image's MIME type. */
      mimeType: string
      /** Where it came from, when it has a URI. */
      uri?: string | null
    }
  | {
      /** A tool call the agent made. */
      kind: "toolUse"
      /** The agent's id for the call. */
      toolUseId?: string | null
      /** The tool's name. */
      toolName: string
      /** The call's input, as text, cut to 16 KB. */
      inputPreview?: string | null
      /**
       * The call's status as the agent recorded it (`pending`, `in_progress`, `completed`,
       * `failed`); absent when unknown.
       */
      status?: string | null
    }
  | {
      /** The result of a tool call. */
      kind: "toolResult"
      /** The id of the call it answers. */
      toolUseId?: string | null
      /** The output, as text, cut to 16 KB. */
      outputPreview?: string | null
      /** Whether the tool failed. */
      isError: boolean
      /** The exit code of the command it ran, when recorded. */
      exitCode?: number | null
    }
  | {
      /** The turn failed; the agent's own words. */
      kind: "error"
      /** The error message. */
      message: string
    }

/** Params of `conversations/create`. */
export interface CreateConversationParams {
  /** The workspace folder to create it in. */
  folderId: string
  /** The agent's id: `claude_code`, `codex`, … or `custom:<id>` (see `agents/list`). */
  agent: string
  /** The model to run, as the agent names it; omitted = the agent's default. */
  model?: string | null
  /** The agent mode to run in (e.g. `plan`); omitted = the agent's default. */
  mode?: string | null
  /** A title; omitted = Codeg titles it from the first prompt. */
  title?: string | null
}

/** Result of `conversations/create`. */
export interface CreateConversationResult {
  /** The new conversation's id. */
  id: string
}

/**
 * Params of `conversations/sendPrompt`. The prompt goes through every extension's `prompt.before`
 * hook; it fails with `invalid_state` while a turn is running (wait for `turn.completed`).
 */
export interface SendPromptParams {
  /** The conversation's id. */
  id: string
  /** The prompt's text. */
  text: string
  /** Attachments, in order. */
  attachments?: SendPromptAttachment[]
}

/** An attachment sent with a prompt. */
export type SendPromptAttachment =
  | {
      /** An image. */
      kind: "image"
      /** Its MIME type, e.g. `image/png`. */
      mimeType: string
      /** Its bytes, base64-encoded. */
      data: string
    }
  | {
      /** A file on the machine Codeg's backend runs on, sent as a link the agent reads itself. */
      kind: "file"
      /** Absolute, or relative to the conversation's folder. */
      path: string
    }
  | {
      /** Text sent along as a named resource. */
      kind: "text"
      /** A name for it, e.g. `issue-123.md`. */
      name: string
      /** The text. */
      text: string
    }

/** Result of `conversations/sendPrompt`. */
export type SendPromptResult =
  | {
      /** The prompt went to the agent; `turn.completed` reports the end of the turn. */
      kind: "sent"
      /** The id of the user message it became, when known. */
      messageId?: string | null
    }
  | {
      /** An extension's `prompt.before` hook refused it. Nothing was sent. */
      kind: "denied"
      /** The reason the hook gave. */
      reason: string
      /** The extension that refused. */
      extension?: InstanceId | null
    }

/** Params of `conversations/cancel`. */
export interface CancelConversationParams {
  /** The conversation's id. */
  id: string
}

/** Result of `conversations/cancel`. */
export interface CancelConversationResult {
  /** `true` when a running turn was cancelled; `false` when none was running. */
  cancelled: boolean
}

// ---- api/folders.rs ----

/** Params of `folders/list`. No filters yet: send `{}`. */
export interface ListFoldersParams {}

/** Result of `folders/list`. */
export interface FolderList {
  /**
   * The open folders, in the sidebar's order. Worktree folders follow the repository they were
   * created from.
   */
  folders: Folder[]
}

/** Params of `folders/get`. */
export interface GetFolderParams {
  /** The folder's id. */
  id: string
}

/** A workspace folder: a directory on the machine Codeg's backend runs on. */
export interface Folder {
  /** The folder's id. */
  id: string
  /** The directory's name. */
  name: string
  /** The directory's absolute path. */
  path: string
  /** The display name the user gave it, when set. */
  alias?: string | null
  /** The git branch Codeg last saw checked out; use `git/head` for the current one. */
  gitBranch?: string | null
  /** For a worktree folder, the folder of the repository it was created from. */
  parentId?: string | null
  /** The agent new conversations in it use by default, when set. */
  defaultAgent?: string | null
  /** When it was last opened (Unix epoch milliseconds). */
  lastOpenedAt: number
}

/** Params of `git/status`. */
export interface GitStatusParams {
  /** The folder's id. */
  folderId: string
}

/** Result of `git/status`. */
export interface GitStatusResult {
  /** Whether the folder is a git work tree. When `false`, `entries` is empty. */
  isRepo: boolean
  /** The changed and untracked files. */
  entries: GitStatusEntry[]
}

/** One changed or untracked file. */
export interface GitStatusEntry {
  /** The file's path, relative to the work tree's root. */
  path: string
  /** git's two-letter porcelain status, trimmed: `M`, `A`, `D`, `R`, `??`, `MM`, `AM`, … */
  status: string
}

/** Params of `git/head`. */
export interface GitHeadParams {
  /** The folder's id. */
  folderId: string
}

/** Result of `git/head`: what the folder's work tree has checked out. */
export interface GitHead {
  /** Whether the folder is a git work tree. */
  isRepo: boolean
  /**
   * The checked-out branch (also right after `git init`, before the first commit); absent when
   * detached or not a repository.
   */
  branch?: string | null
  /** Whether HEAD points at a commit rather than a branch. */
  detached: boolean
  /** The short hash of the detached commit, when there is one. */
  shortSha?: string | null
}

// ---- api/logging.rs ----

/** Params of the `log` notification. */
export interface LogParams {
  /** How severe. */
  level: LogLevel
  /** The message, cut to 16 KB. */
  message: string
  /** Structured detail, logged as JSON next to the message. */
  data?: unknown
}

/** The severity of a log line. */
export type LogLevel = "error" | "warn" | "info" | "debug" | "trace"

// ---- api/notify.rs ----

/** Params of `notify/system`. */
export interface SystemNotificationParams {
  /** The title, at most 200 characters. */
  title: string
  /** The body, at most 4000 characters. */
  body: string
  /** What clicking it opens, where the platform reports clicks. */
  open?: NotifyTarget | null
}

/** Params of `notify/toast`. */
export interface ToastParams {
  /** The message, at most 4000 characters. */
  message: string
  /** A title above it, at most 200 characters. */
  title?: string | null
  /** Its tone; omitted = `info`. */
  tone?: ToastTone | null
  /** What its action button opens. */
  open?: NotifyTarget | null
}

/** The tone of a toast. */
export type ToastTone = "info" | "success" | "warning" | "error"

/** Params of `notify/channel`. */
export interface ChannelMessageParams {
  /** The message, at most 4000 characters. */
  text: string
  /** The channel to send to; omitted = every channel the user enabled. */
  channelId?: string | null
}

/** Something a notification or toast opens in Codeg. */
export type NotifyTarget =
  | {
      /** A conversation. */
      kind: "conversation"
      /** The conversation's id. */
      conversationId: string
    }
  | {
      /** A board task. */
      kind: "task"
      /** The task's id. */
      taskId: string
    }
  | {
      /** One of this extension's panels. */
      kind: "panel"
      /** The panel's `id` in the manifest. */
      panel: string
    }
  | {
      /** A web page, in the system browser. */
      kind: "url"
      /** An `http` or `https` URL. */
      url: string
    }

// ---- api/permissions.rs ----

/**
 * Params of `permissions/respond`. Errors: `not_found` when no such request is pending;
 * `invalid_state` when the answer cannot take effect now; `invalid_params` for `ask`.
 */
export interface RespondPermissionParams {
  /** The request's id, from the `permission.requested` event or the `permission.request` hook. */
  requestId: string
  /**
   * The conversation the request belongs to, when known; lets Codeg find the request without
   * searching every session.
   */
  conversationId?: string | null
  /** The answer. */
  decision: PermissionDecision
  /** Why, for the user; shown with a rejection. */
  reason?: string | null
}

/** Result of `permissions/respond`: the answer took effect. */
export interface RespondPermissionResult {
  /** The option of the request the decision was answered with. */
  optionId: string
}

// ---- api/storage.rs ----

/** Params of `storage/get`. */
export interface StorageGetParams {
  /** The key: 1 to 256 bytes, no control characters. */
  key: string
}

/** Result of `storage/get`. */
export interface StorageGetResult {
  /** Whether the key has a value. */
  found: boolean
  /** The value, when found. */
  value?: unknown
}

/**
 * Params of `storage/set`. Fails with `invalid_params` when the value is larger than 256 KB, and
 * with `rate_limited` when it would take the extension's storage past 5 MB.
 */
export interface StorageSetParams {
  /** The key: 1 to 256 bytes, no control characters. */
  key: string
  /** Any JSON value, at most 256 KB as JSON text. */
  value: unknown
}

/** Params of `storage/delete`. */
export interface StorageDeleteParams {
  /** The key (1 to 256 bytes). */
  key: string
}

/** Params of `storage/keys`. */
export interface StorageKeysParams {
  /** Only keys starting with this prefix. */
  prefix?: string | null
}

/** Result of `storage/keys`. */
export interface StorageKeysResult {
  /** The keys, sorted. */
  keys: string[]
}

/** Params of `settings/get`. */
export interface SettingsGetParams {
  /** Only these keys; omitted = every setting. */
  keys?: SettingKey[] | null
}

/**
 * The extension's settings: the result of `settings/get`, and the params of the `settings/changed`
 * notification.
 */
export interface SettingsValues {
  /** Values by setting key. A setting without a value and without a default is absent. */
  values: { [k: string]: unknown }
}

/** Params of `secrets/get`. */
export interface SecretGetParams {
  /** The key: 1 to 128 characters of `A-Z a-z 0-9 _ . -`. */
  key: SettingKey
}

/** Result of `secrets/get`. */
export interface SecretGetResult {
  /** The secret, when one is stored under the key. */
  value?: string | null
}

/** Params of `secrets/set`. */
export interface SecretSetParams {
  /** The key: 1 to 128 characters of `A-Z a-z 0-9 _ . -`. */
  key: SettingKey
  /** The secret, at most 2048 bytes of UTF-8. */
  value: string
}

/** Params of `secrets/delete`. */
export interface SecretDeleteParams {
  /** The key. */
  key: SettingKey
}

// ---- api/tasks.rs ----

/** Params of `tasks/list`. */
export interface ListTasksParams {
  /** Only the tasks of this workspace folder. */
  folderId?: string | null
  /** Also list archived tasks (default: no). */
  includeArchived?: boolean
  /** Page size, 1 to 200 (default 50). */
  limit?: number | null
  /** The `nextCursor` of the previous page; omit for the first page. */
  cursor?: string | null
}

/** One page of `tasks/list`. */
export interface TaskList {
  /** The tasks, in the board's order. */
  tasks: Task[]
  /** Pass it as `cursor` for the next page; absent on the last page. */
  nextCursor?: string | null
}

/** Params of `tasks/get`. */
export interface GetTaskParams {
  /** The task's id. */
  id: string
}

/** A board task: a work order an agent runs in its own git worktree. */
export interface Task {
  /** The task's id. */
  id: string
  /** The workspace folder it belongs to. */
  folderId: string
  /** Its title. */
  title: string
  /** Its work order, as text. */
  prompt: string
  /** Where it stands. */
  status: TaskStatus
  /** The agent that runs (or ran) it, when one is configured. */
  agent?: string | null
  /** The conversation of its current run. */
  conversationId?: string | null
  /** The folder of its worktree, once created. */
  worktreeFolderId?: string | null
  /** The branch its worktree started from. */
  baseBranch?: string | null
  /** The branch its work is on. */
  workBranch?: string | null
  /** Why it failed (status `failed`). */
  failureReason?: string | null
  /** The agent's summary of the result, once it finished a run. */
  resultSummary?: string | null
  /** Files changed by its work. */
  filesChanged?: number | null
  /** Lines added by its work. */
  additions?: number | null
  /** Lines removed by its work. */
  deletions?: number | null
  /** When it is planned to start (Unix epoch milliseconds). */
  scheduledAt?: number | null
  /** Whether it is archived. */
  archived: boolean
  /** When it was created (Unix epoch milliseconds). */
  createdAt: number
  /** When it last changed (Unix epoch milliseconds). */
  updatedAt: number
  /** When its current run started (Unix epoch milliseconds). */
  startedAt?: number | null
  /** When it finished (Unix epoch milliseconds). */
  finishedAt?: number | null
}

/** Where a board task stands. */
export type TaskStatus =
  | "todo"
  | "queued"
  | "preparing"
  | "running"
  | "awaitingInput"
  | "review"
  | "merging"
  | "done"
  | "failed"
  | "cancelled"

/** Params of `tasks/create`. The task lands in the to-do column; call `tasks/start` to run it. */
export interface CreateTaskParams {
  /** The workspace folder (a git repository) the task works in. */
  folderId: string
  /** Its title. */
  title: string
  /** Its work order: the prompt the agent gets. */
  prompt: string
  /** The agent to run it with; omitted = the folder's task settings. */
  agent?: string | null
  /** The model, as the agent names it; omitted = the default. */
  model?: string | null
  /** The agent mode; omitted = the default. */
  mode?: string | null
  /**
   * The branch its worktree starts from and its work lands on; omitted = whatever the folder has
   * checked out when the task starts.
   */
  baseBranch?: string | null
}

/** Params of `tasks/start`. */
export interface StartTaskParams {
  /** The task's id. */
  id: string
}

/** Params of `tasks/cancel`. */
export interface CancelTaskParams {
  /** The task's id. */
  id: string
  /** Why, shown on the task. */
  reason?: string | null
}

/** Params of `tasks/addNote`: a note for the next run of a task waiting to run again. */
export interface AddTaskNoteParams {
  /** The task's id. */
  id: string
  /** The note. */
  text: string
}

// ---- api/ui.rs ----

/** Params of `ui/openPanel`. */
export interface OpenPanelParams {
  /** The panel's `id` in the manifest. */
  panel: string
  /** Where to open it (one of its placements); omitted = its first one. */
  placement?: PanelPlacement | null
  /**
   * For the `workspace` placement: the folder whose side panel shows it; omitted = the folder the
   * window shows.
   */
  folderId?: string | null
}

// ---- api/usage.rs ----

/** Params of `usage/summary`. */
export interface UsageSummaryParams {
  /** The time range; `{}` = everything recorded. */
  range: UsageRange
  /** Only this workspace folder (and the worktree folders created under it). */
  folderId?: string | null
  /** Only this agent. */
  agent?: string | null
}

/** A time range. Either end may be left open. */
export interface UsageRange {
  /** Start, inclusive (Unix epoch milliseconds); omitted = from the first recorded turn. */
  start?: number | null
  /** End, exclusive (Unix epoch milliseconds); omitted = up to now. */
  end?: number | null
}

/** Result of `usage/summary`. */
export interface UsageSummary {
  /** The range actually summed (open ends resolved). */
  range: UsageRange
  /** The totals. */
  totals: UsageTotals
  /** The totals per agent, largest first. */
  byAgent: UsageBreakdown[]
  /** The totals per model, largest first. */
  byModel: UsageBreakdown[]
  /**
   * Whether the range held more records than one query sums: the numbers then cover only the start
   * of the range.
   */
  truncated: boolean
}

/** Token totals. */
export interface UsageTotals {
  /** Input tokens. */
  inputTokens: number
  /** Output tokens. */
  outputTokens: number
  /** Input tokens written to the prompt cache. */
  cacheCreationTokens: number
  /** Input tokens read from the prompt cache. */
  cacheReadTokens: number
  /** All of the above. */
  totalTokens: number
  /** Model calls counted. */
  turnCount: number
  /** Conversations they belong to. */
  conversationCount: number
}

/** The totals of one agent or one model. */
export interface UsageBreakdown {
  /** The agent's id or the model's name. */
  key: string
  /** A display name for it. */
  label: string
  /** Its totals. */
  totals: UsageTotals
}

// ---- contrib.rs ----

/**
 * Params of `ui/panelPost`: replace a declarative panel's spec, write into its state, or both (the
 * spec first, then the state patch).
 */
export interface PanelPost {
  /** The panel's `id` in the manifest (a `declarative` panel). */
  panel: string
  /** A whole new json-render spec, at most 256 KB. */
  spec?: PanelSpec | null
  /** Writes into the panel's state. */
  state?: PanelStatePatch | null
}

/**
 * A json-render spec: a flat map of elements and the key of the root one, optionally with an
 * initial state.
 */
export interface PanelSpec {
  /** The key of the root element. */
  root: string
  /**
   * The elements by key: `{type, props, children?, slots?, visible?, on?, repeat?, watch?}` as
   * json-render defines them.
   */
  elements: { [k: string]: unknown }
  /** The initial state the elements read and write. */
  state?: { [k: string]: unknown } | null
}

/**
 * Writes into a panel's state: each key is a JSON Pointer into the state (`/issues`,
 * `/filter/status`, `/rows/0`), each value what to put there. The pointer `""` replaces the whole
 * state (its value must be an object). Applied in byte order of the pointers; the index equal to
 * an array's length (or `-`) appends; `null` is stored as `null`. No pointer may pass through
 * `__proto__`, `constructor` or `prototype`, and no value may contain a `__proto__` key.
 */
export type PanelStatePatch = { [k: string]: unknown }

/**
 * Params of `ui/statusBar`: set one of the status bar items the manifest declares
 * (`contributes.statusBar`). Each call replaces the item's whole state.
 */
export interface StatusBarItemUpdate {
  /** The item's `id` in the manifest. */
  id: string
  /** The text, at most 64 characters. */
  text?: string
  /** A Lucide icon name shown before the text, e.g. `bug`. */
  icon?: string | null
  /** The color; omitted = `neutral`. */
  tone?: StatusBarTone | null
  /** Shown on hover, at most 512 characters. */
  tooltip?: string | null
  /** The extension command a click runs. */
  command?: CommandRef | null
  /** Hide the item (until the next update). */
  hidden?: boolean
}

/** The color of a status bar item. */
export type StatusBarTone = "neutral" | "attention" | "success" | "warning" | "error"

/** One of the extension's commands, with arguments. */
export interface CommandRef {
  /** The command's `id` in the manifest. */
  id: string
  /** Arguments passed to `command/invoke`. */
  args?: unknown
}

/**
 * Params of `ui/navBadge`: set the count badge of the sidebar navigation row of a panel that
 * declares `nav: {badge: true}`.
 */
export interface NavBadgeUpdate {
  /** The panel's `id` in the manifest. */
  panel: string
  /** The count; `0` or omitted hides the badge. */
  count?: number | null
  /** The color; omitted = `attention`. */
  tone?: NavBadgeTone | null
}

/** The color of a navigation badge. */
export type NavBadgeTone = "attention" | "error"


// ---- protocol/jsonrpc.rs ----

/** The id of a request: an integer or a string. */
export type RequestId = number | string

/** A request: a call that gets exactly one response with the same `id`. */
export interface Request {
  /** Always `"2.0"`. */
  jsonrpc: "2.0"
  /** Chosen by the sender, unique among its requests still waiting. */
  id: RequestId
  /** The method name. */
  method: string
  /** The params: an object; may be left out when the method takes none. */
  params?: unknown
}

/** A notification: a call without an `id`, which gets no response. */
export interface Notification {
  /** Always `"2.0"`. */
  jsonrpc: "2.0"
  /** The method name. */
  method: string
  /** The params: an object; may be left out when the method takes none. */
  params?: unknown
}

/**
 * Params of `$/cancelRequest`: the sender gives up on one of its own requests. The receiver
 * stops working on it if it can and still answers it (usually with an error); a late answer is
 * ignored.
 */
export interface CancelParams {
  /** The `id` of the request to cancel. */
  id: RequestId
}

/**
 * The answer to a request: exactly one of `result` (any JSON value, `null` included) and
 * `error`. `id` is `null` only when the request's id could not be read.
 */
export type Response =
  | {
      jsonrpc: "2.0"
      id: RequestId
      result: unknown
    }
  | {
      jsonrpc: "2.0"
      id: RequestId | null
      error: ExtError
    }

/** One line of the protocol: a request, a notification or a response. */
export type Message = Request | Notification | Response

// ---- protocol/messages.rs ----

/**
 * Params of `initialize`, the first message the host sends.
 *
 * In `migrate` mode the process is started only to migrate settings: `settings` holds no
 * secret values (`setSecretKeys` lists the secret settings that have one), the only request
 * that follows is `settings/migrate`, and the only host methods it may call are `log` and
 * `settings/get`.
 */
export interface InitializeParams {
  /** The host API version Codeg speaks. */
  api: ApiVersion
  /** Codeg's version. */
  codegVersion: string
  /** The extension being started. */
  extension: InitializeExtension
  /** The capabilities the user granted. */
  grantedCapabilities: Capability[]
  /** The extension's settings, by key. */
  settings: {
    [k: string]: unknown
  }
  /**
   * In `migrate` mode: the keys of secret settings that have a value (their values are not
   * sent). Omitted when empty.
   */
  setSecretKeys?: string[]
  /**
   * In `migrate` mode: the keys of every secret field of the new settings
   * schema, whether or not it has a value, so the extension can refuse a
   * migration result that carries one. Omitted when empty.
   */
  secretSettingKeys?: SettingKey[]
  /** Codeg's interface language, e.g. `zh-CN`. */
  locale: string
  /** The platform the backend runs on. */
  platform: PlatformKey
  /** `normal`, or `migrate` for a settings migration run. */
  mode: RunMode
}

/** The extension a process is started for. */
export interface InitializeExtension {
  /** The manifest `id`. */
  id: ExtensionId
  /** Which copy runs: the `id`, or `dev:<id>` for a linked development folder. */
  instance: InstanceId
  /** This activation's id; it changes on every enable, reload and update. */
  activation: ActivationId
  /** The extension's title in Codeg's interface language. */
  name: string
  /** The manifest `version`. */
  version: string
  /** The extension's own data directory (absolute); it survives updates and is deleted on uninstall. */
  dataDir: string
}

/**
 * Result of `initialize`: what the process handles, and the status bar and navigation badge
 * values to show right away.
 */
export interface InitializeResult {
  /** What the process has handlers for. Ignored in `migrate` mode. */
  handlers: Handlers
  /** Initial values of status bar items declared in the manifest. Omitted when empty. */
  statusBar?: StatusBarItemUpdate[]
  /** Initial value of the navigation badge. Omitted when empty. */
  navBadges?: NavBadgeUpdate[]
}

/**
 * What a process has handlers for. Each list holds ids its manifest declares; Codeg only sends
 * a process what it declared and has a handler for.
 */
export interface Handlers {
  /** Command ids it handles (`command/invoke`). */
  commands?: string[]
  /** Panel ids whose requests it handles (`panel/request`). */
  panels?: string[]
  /** Hooks it handles (`hook/run`). */
  hooks?: HookEvent[]
  /** Events it wants (`event/deliver`). */
  events?: EventName[]
  /** Model tool ids it handles (`tool/call`). */
  tools?: string[]
}

/**
 * Params of `command/invoke`: run one of the extension's commands (from the command palette,
 * its keybinding, a status bar item or `codeg-cli`). The result is passed back to the caller as
 * is; the palette ignores it.
 */
export interface CommandInvokeParams {
  /** The command's `id` in the manifest. */
  id: string
  /** Arguments, when the caller passed any. */
  args?: unknown
}

/**
 * Params of `panel/request`: a panel (a declarative panel's action, an iframe panel's
 * `codeg.request`) asks the process for something. The result goes back to the panel as is.
 */
export interface PanelRequestParams {
  /** The panel's `id` in the manifest. */
  panel: string
  /** The request's name, chosen by the extension. */
  name: string
  /** The request's input. */
  input?: unknown
  /** Where the panel is shown. */
  context?: PanelContext | null
}

/** Where a panel is shown when it makes a request. */
export interface PanelContext {
  /** The workspace folder the window shows, if any. */
  folderId?: string | null
  /** The conversation the window shows, if any. */
  conversationId?: string | null
}

/**
 * Params of `tool/call`: an agent calls one of the extension's model tools.
 *
 * A string result is given to the agent as text; an object result as its JSON text plus
 * structured content.
 */
export interface ToolCallParams {
  /** The tool's `id` in the manifest. */
  tool: string
  /** The input the agent sent; it matches the tool's declared input schema. */
  input: unknown
  /** The calling agent's conversation, when known. */
  conversationId?: string | null
}

/**
 * Params of `settings/migrate`: turn settings written under an older settings version into the
 * current one. Sent only in `migrate` mode.
 */
export interface SettingsMigrateParams {
  /** The settings version `value` was written under. */
  fromVersion: number
  /** The kept values, without any secret setting. */
  value: {
    [k: string]: unknown
  }
  /**
   * The keys of secret settings that have a value. Secret values are never migrated: they stay
   * as they are. Omitted when empty.
   */
  setSecretKeys?: string[]
}

/**
 * Result of `settings/migrate`: the migrated values. They must pass the new settings schema
 * and must not contain any secret setting, or the migration fails and the old values stay.
 */
export interface SettingsMigrateResult {
  /** The settings under the new version, by key. */
  value: {
    [k: string]: unknown
  }
}

/**
 * Params of `contrib/request`: the single entry point of the second phase's UI mount points
 * (slash commands, attachment sources, tool renderers, …). The result is checked against the
 * mount point's own schema.
 */
export interface ContribRequestParams {
  /** The mount point, e.g. `slashCommand`. */
  kind: string
  /** The contribution's `id` in the manifest. */
  id: string
  /** The request's input. */
  input?: unknown
}

/**
 * The answer to `hook/run`: the output type of the hook named by the request's `event`
 * (session.open.before: SessionOpenOutput, prompt.before: PromptBeforeOutput,
 * permission.request: PermissionRequestOutput, hostTool.before: HostToolBeforeOutput).
 * `null` or `{}` changes nothing.
 */
export type HookOutput =
  | SessionOpenOutput
  | PromptBeforeOutput
  | PermissionRequestOutput
  | HostToolBeforeOutput
  | null

// ---- hooks/mod.rs ----

/** Who started what a hook is about. */
export type Origin =
  | {
      kind: "user"
    }
  | {
      kind: "automation"
    }
  | {
      kind: "task"
    }
  | {
      kind: "chatChannel"
    }
  | {
      kind: "assistant"
    }
  | {
      kind: "delegation"
    }
  | {
      kind: "cli"
    }
  | {
      kind: "extension"
      /** Which extension (`dev:` prefixed for a linked development folder). */
      instance: InstanceId
    }

/** An extension's refusal: the action does not happen and the user is told why. */
export interface Deny {
  /** Why, in the user's words; shown to the user. */
  reason?: string
}

/**
 * The `params` of a `hook/run` request: which hook, and its input.
 *
 * On the wire: `{"event": "prompt.before", "payload": {…}}`.
 */
export type HookPayload =
  | {
      event: "session.open.before"
      payload: SessionOpenInput
    }
  | {
      event: "prompt.before"
      payload: PromptBeforeInput
    }
  | {
      event: "permission.request"
      payload: PermissionRequestInput
    }
  | {
      event: "hostTool.before"
      payload: HostToolBeforeInput
    }

// ---- hooks/session.rs ----

/** Why a session's agent is being started. `fork`: environment changes do not apply. */
export type SessionOpenReason = "new" | "resume" | "load" | "fork"

/** The input of `session.open.before`. */
export interface SessionOpenInput {
  /** The agent's id, e.g. `claude_code` or `custom:goose`. */
  agent: string
  /** The workspace folder, when the session belongs to one. */
  folderId?: string | null
  /** The conversation, when it already exists. */
  conversationId?: string | null
  /** The directory the agent runs in, on the machine Codeg's backend runs on. */
  workingDir?: string | null
  /** Why the agent is being started. */
  reason: SessionOpenReason
  /** Who started the session. */
  origin: Origin
}

/**
 * One extension's change to one of the MCP servers its own manifest declares under
 * `contributes.mcp`. Entries naming any other server are dropped.
 */
export interface McpDirective {
  /** The server's `id` in this extension's manifest. */
  id: string
  /** `true` adds the server to this session, `false` leaves it out; omitted keeps the manifest's default. */
  enabled?: boolean | null
  /** Environment variables for the server, over the ones the manifest declares. */
  env?: {
    [k: string]: string
  }
}

/** One extension's answer to `session.open.before`. Every field is optional; `{}` changes nothing. */
export interface SessionOpenOutput {
  /**
   * Environment variables for the agent process. When several extensions set the same name,
   * the later one in extension id order wins. Ignored for a fork.
   */
  env?: {
    [k: string]: string
  }
  /** Changes to this extension's own MCP servers for this session. */
  mcp?: McpDirective[]
  /**
   * Instructions for the agent: each at most 8 KB (UTF-8), at most 32 KB per launch over all
   * extensions; over-limit ones are dropped.
   */
  instructions?: string[]
  /** Refuse to start the session. */
  deny?: Deny | null
}

// ---- hooks/prompt.rs ----

/** What is being sent: a prompt that starts a turn, a steer while a turn runs, or feedback. */
export type PromptKind = "prompt" | "steer" | "feedback"

/** The kind of an attachment. */
export type PromptAttachmentKind = "image" | "resource" | "resourceLink"

/** An attachment of the prompt. Its content is not included. */
export interface PromptAttachment {
  /** Identifies the attachment within this call; use it in `removeAttachments`. */
  id: string
  /** What kind of attachment. */
  kind: PromptAttachmentKind
  /** Its name, when it has one. */
  name?: string | null
  /** Its MIME type, when known. */
  mimeType?: string | null
  /** Its URI, when it has one. */
  uri?: string | null
}

/** The input of `prompt.before`. */
export interface PromptBeforeInput {
  /** The conversation, when it already exists. */
  conversationId?: string | null
  /** The workspace folder, when the conversation belongs to one. */
  folderId?: string | null
  /** The agent's id, e.g. `claude_code`. */
  agent: string
  /** A prompt, a steer or feedback. */
  kind: PromptKind
  /** Who is sending it. */
  origin: Origin
  /** The text: the prompt's text blocks in order, joined with a blank line (usually exactly one). */
  text: string
  /** The attachments, in order. */
  attachments?: PromptAttachment[]
}

/** Text to add after the prompt. */
export interface PromptAppend {
  /** The text. */
  text: string
  /**
   * `true` (the default): appended as ordinary text the user sees. `false`: sent to the agent in
   * a hidden extension context frame (at most 32 KB per extension).
   */
  visible?: boolean
}

/** One extension's answer to `prompt.before`. Every field is optional; `{}` changes nothing. */
export interface PromptBeforeOutput {
  /** New text for the prompt, replacing `text`. */
  replace?: string | null
  /** Ids of attachments to remove. Attachments cannot be added. */
  removeAttachments?: string[]
  /** Text to add after the prompt. */
  append?: PromptAppend[]
  /** Refuse to send. The user keeps their text and sees the reason. */
  deny?: Deny | null
}

// ---- hooks/permission.rs ----

/** The kind of a permission option, as the agent declares it (the Agent Client Protocol's spelling). */
export type PermissionOptionKind = "allow_once" | "allow_always" | "reject_once" | "reject_always"

/** An option the agent offers for this request. */
export interface PermissionOption {
  /** The option's id in this request. */
  optionId: string
  /** Its label. */
  name: string
  /** What choosing it means. */
  kind: PermissionOptionKind
}

/** A file location a tool call touches. */
export interface ToolLocation {
  /** The path, on the machine Codeg's backend runs on. */
  path: string
  /** The line, when the agent gave one. */
  line?: number | null
}

/** The tool call a permission request is about. */
export interface PermissionToolCall {
  /** The agent's id for the call. */
  toolCallId?: string | null
  /**
   * The call's kind as the agent reports it (`read`, `edit`, `delete`, `move`, `search`,
   * `execute`, `think`, `fetch`, `other`).
   */
  kind?: string | null
  /** The call's title. */
  title?: string | null
  /** Files it touches. */
  locations?: ToolLocation[]
  /**
   * The call's raw input, as the agent sent it. When its JSON text is larger than 1 MB this is
   * instead a string holding the first 1 MB of that text, and `rawInputTruncated` is `true`.
   * (In events the cut is at 16 KB.)
   */
  rawInput?: unknown
  /** Whether `rawInput` was cut. A truncated request can be rejected by an extension but not allowed. */
  rawInputTruncated?: boolean
}

/** The input of `permission.request`. */
export interface PermissionRequestInput {
  /** The conversation, when known. */
  conversationId?: string | null
  /** The workspace folder, when the conversation belongs to one. */
  folderId?: string | null
  /** The agent's id, e.g. `claude_code`. */
  agent: string
  /** The request's id; `permissions/respond` takes the same id. */
  requestId: string
  /** What the agent wants to do. */
  toolCall: PermissionToolCall
  /** The options the agent offers. */
  options: PermissionOption[]
}

/**
 * An answer to a permission request: from a `permission.request` handler, or the `decision` of
 * `permissions/respond`. The host picks the one option with the matching kind; when there is
 * none, or more than one, the user is asked instead.
 */
export type PermissionDecision =
  | "allow_once"
  | "allow_always"
  | "reject_once"
  | "reject_always"
  | "ask"

/** One extension's answer to `permission.request`. */
export interface PermissionRequestOutput {
  /** The decision; omitted means `ask`. */
  decision?: PermissionDecision
  /** Why, for the user; shown with a rejection or on the card. */
  reason?: string | null
}

// ---- hooks/host_tool.rs ----

/** What Codeg is about to do for the agent. */
export type HostToolCall =
  | {
      kind: "writeFile"
      /** The file's absolute path, on the machine Codeg's backend runs on. */
      path: string
    }
  | {
      kind: "terminal"
      /** The command. */
      command: string
      /** Its arguments. */
      args?: string[]
      /** The directory it runs in, when the agent gave one. */
      cwd?: string | null
    }

/** The input of `hostTool.before`. */
export interface HostToolBeforeInput {
  /** The conversation, when known. */
  conversationId?: string | null
  /** The workspace folder, when the conversation belongs to one. */
  folderId?: string | null
  /** The agent's id, e.g. `claude_code`. */
  agent: string
  /** What Codeg is about to do. */
  tool: HostToolCall
}

/** One extension's answer to `hostTool.before`: `{}` lets it proceed. */
export interface HostToolBeforeOutput {
  /** Refuse: the agent gets an error with this reason. */
  deny?: Deny | null
}

// ---- events.rs ----

/** Payload of `session.started` and `session.closed`: an agent session of a conversation was started, or ended. */
export interface SessionEvent {
  /** The conversation, once the session is bound to one. */
  conversationId?: string | null
  /** The agent's id. */
  agent: string
  /** The workspace folder, when the session belongs to one. */
  folderId?: string | null
  /** Who started the session, when known. */
  origin?: Origin | null
}

/** Payload of `session.error`: an agent session reported an error. */
export interface SessionErrorEvent {
  /** The conversation, once the session is bound to one. */
  conversationId?: string | null
  /** The agent's id. */
  agent: string
  /** The workspace folder, when the session belongs to one. */
  folderId?: string | null
  /** Who started the session, when known. */
  origin?: Origin | null
  /** What went wrong. */
  message: string
  /** A stable code for it, when Codeg has one (e.g. `initialize_timeout`). */
  code?: string | null
  /** Whether the session ended because of it; `false` when the next prompt can still work. */
  fatal: boolean
}

/** What produced a turn. */
export type TurnOrigin = "prompt" | "agentInitiated" | "agentInitiatedSuperseded"

/** Payload of `turn.completed`: the agent finished a turn. */
export interface TurnCompletedEvent {
  /** The conversation, when the session is bound to one. */
  conversationId?: string | null
  /** The agent's id. */
  agent: string
  /** The workspace folder, when the session belongs to one. */
  folderId?: string | null
  /** What produced the turn. */
  origin: TurnOrigin
  /**
   * Why it ended, as the agent reported it: `end_turn`, `max_tokens`, `max_turn_requests`,
   * `refusal`, `cancelled`, or Codeg's `rejected` for a prompt the agent never took.
   */
  stopReason: string
  /** The turn's token usage, when Codeg could get it. */
  usage?: TokenUsage | null
}

/** Payload of `tool.called`: the agent started a tool call. */
export interface ToolCalledEvent {
  /** The conversation, when the session is bound to one. */
  conversationId?: string | null
  /** The agent's id for the call; `tool.updated` refers to it. */
  toolCallId: string
  /**
   * The call's kind as the agent reports it (`read`, `edit`, `delete`, `move`, `search`,
   * `execute`, `think`, `fetch`, `other`).
   */
  kind: string
  /** The call's title. */
  title: string
  /** Its status: `pending`, `in_progress`, `completed` or `failed`. */
  status: string
  /** Files it touches. */
  locations: ToolLocation[]
  /**
   * The call's input, as the agent sent it. When its JSON text is larger than 16 KB this is
   * instead a string holding the first 16 KB of that text, and `rawInputTruncated` is `true`.
   */
  rawInput?: unknown
  /** Whether `rawInput` was cut. */
  rawInputTruncated: boolean
}

/** Payload of `tool.updated`: a tool call changed. Absent fields did not change. */
export interface ToolUpdatedEvent {
  /** The conversation, when the session is bound to one. */
  conversationId?: string | null
  /** The call, as `tool.called` named it. */
  toolCallId: string
  /** Its new title. */
  title?: string | null
  /** Its new status: `pending`, `in_progress`, `completed` or `failed`. */
  status?: string | null
  /** Its new file locations. */
  locations?: ToolLocation[] | null
  /** Its new input; cut like `tool.called`'s (16 KB). */
  rawInput?: unknown
  /** Whether `rawInput` was cut. */
  rawInputTruncated: boolean
}

/** Payload of `permission.requested`: the agent asked for permission and the request is waiting for an answer. */
export interface PermissionRequestedEvent {
  /** The conversation, when the session is bound to one. */
  conversationId?: string | null
  /** The workspace folder, when the session belongs to one. */
  folderId?: string | null
  /** The agent's id. */
  agent: string
  /** The request's id; `permissions/respond` takes it. */
  requestId: string
  /**
   * What the agent wants to do. Its raw input is cut to 16 KB here (the `permission.request`
   * hook sees up to 1 MB).
   */
  toolCall: PermissionToolCall
  /** The options the agent offers. */
  options: PermissionOption[]
}

/** Payload of `permission.resolved`: a permission request was answered, or withdrawn. */
export interface PermissionResolvedEvent {
  /** The conversation, when the session is bound to one. */
  conversationId?: string | null
  /** The request's id. */
  requestId: string
  /**
   * The option that took effect; absent when the request was withdrawn (by the agent, or
   * because the turn ended) instead of answered.
   */
  optionId?: string | null
  /** What that option means. */
  optionKind?: PermissionOptionKind | null
  /**
   * Who answered: a person, an IM channel, a `codeg-cli` policy, the assistant, or an
   * extension. Absent when withdrawn.
   */
  answeredBy?: Origin | null
}

/** How a board task changed. */
export type TaskChangeKind = "updated" | "deleted"

/** Payload of `task.changed`: a board task was created, changed or deleted. */
export interface TaskChangedEvent {
  /** The task's id. */
  taskId: string
  /** The workspace folder it belongs to. */
  folderId: string
  /** How it changed. */
  change: TaskChangeKind
  /** Its status now (for a deleted task, the last one). */
  status: TaskStatus
  /** Its status before, when the change moved it and Codeg knows from where. */
  previousStatus?: TaskStatus | null
}

/** Payload of `automation.run.started`: an automation run started. */
export interface AutomationRunStartedEvent {
  /** The automation's id. */
  automationId: string
  /** The run's id. */
  runId: string
  /** How it was started: `schedule` or `manual`. */
  trigger: string
}

/** Payload of `automation.run.finished`: an automation run ended. */
export interface AutomationRunFinishedEvent {
  /** The automation's id. */
  automationId: string
  /** The run's id. */
  runId: string
  /** How it ended: `succeeded`, `failed` or `cancelled`. */
  status: AutomationRunStatus
  /** The conversation the run worked in, when it got that far. */
  conversationId?: string | null
  /** Why it failed. */
  error?: string | null
}

/**
 * Payload of `git.committed`: Codeg made a commit (from its git panel or a task merge). Commits
 * made by an agent's own `git` commands, or outside Codeg, are not reported.
 */
export interface GitCommittedEvent {
  /** The workspace folder, when the work tree is one. */
  folderId?: string | null
  /** The work tree's absolute path. */
  path: string
  /** The new commit's hash, when Codeg read it. */
  commit?: string | null
  /** The branch it was made on; absent on a detached HEAD. */
  branch?: string | null
  /** How many files it changed. */
  files: number
}

/** Payload of `git.pushed`: Codeg pushed a branch. */
export interface GitPushedEvent {
  /** The workspace folder, when the work tree is one. */
  folderId?: string | null
  /** The work tree's absolute path. */
  path: string
  /** The remote it was pushed to. */
  remote: string
  /** The branch that was pushed. */
  branch?: string | null
  /** The commit the remote branch now points at, when Codeg read it. */
  commit?: string | null
  /** How many commits were pushed, as estimated before the push. */
  commits: number
}

/** How a conversation changed. */
export type ConversationChangeKind = "updated" | "statusChanged" | "deleted"

/** Payload of `conversation.changed`: a conversation was created, changed or deleted. */
export interface ConversationChangedEvent {
  /** The conversation's id. */
  conversationId: string
  /** How it changed. */
  change: ConversationChangeKind
  /** Its status now, for `statusChanged` (and when known otherwise). */
  status?: ConversationStatus | null
}

/**
 * An event as delivered to an extension: the params of the `event/deliver` notification,
 * `{"event": "<name>", "payload": {…}}`.
 */
export type ExtensionEvent =
  | {
      event: "session.started"
      payload: SessionEvent
    }
  | {
      event: "session.closed"
      payload: SessionEvent
    }
  | {
      event: "session.error"
      payload: SessionErrorEvent
    }
  | {
      event: "turn.completed"
      payload: TurnCompletedEvent
    }
  | {
      event: "tool.called"
      payload: ToolCalledEvent
    }
  | {
      event: "tool.updated"
      payload: ToolUpdatedEvent
    }
  | {
      event: "permission.requested"
      payload: PermissionRequestedEvent
    }
  | {
      event: "permission.resolved"
      payload: PermissionResolvedEvent
    }
  | {
      event: "task.changed"
      payload: TaskChangedEvent
    }
  | {
      event: "automation.run.started"
      payload: AutomationRunStartedEvent
    }
  | {
      event: "automation.run.finished"
      payload: AutomationRunFinishedEvent
    }
  | {
      event: "git.committed"
      payload: GitCommittedEvent
    }
  | {
      event: "git.pushed"
      payload: GitPushedEvent
    }
  | {
      event: "conversation.changed"
      payload: ConversationChangedEvent
    }

// ---- frame.rs ----

/**
 * What the host injects into the panel's document, as JSON in
 * `<script type="application/json" id="codeg-frame-bootstrap">`.
 */
export interface FrameBootstrap {
  /** The bridge version (1). */
  version: number
  /** A one-time credential: send it in the hello message. It works once, for this iframe only. */
  credential: string
}

/**
 * A message the frame posts to its parent window (not on the port). The hello hands the host
 * one end of a `MessageChannel` (transferred with the message) and proves which iframe it comes
 * from.
 */
export type FrameWindowMessage = {
  type: "codeg-frame-hello"
  /** The bridge version the frame speaks (1). */
  version: number
  /** The bootstrap's credential. */
  credential: string
}

/** Params of `frame/ready`: the port is accepted. */
export interface FrameReadyParams {
  /** The host API version. */
  api: ApiVersion
  /** The extension the panel belongs to. */
  instance: InstanceId
  /** The panel's `id` in the manifest. */
  panel: string
  /** This iframe's id (changes when the iframe is rebuilt). */
  frameId: string
  /** The host API methods this frame may call (the frame-callable methods the extension holds the capabilities for). */
  methods: string[]
  /** The panel's context. */
  context: FrameContext
}

/** What the panel is shown in: the params of `frame/context`, and part of `frame/ready`. */
export interface FrameContext {
  /** Codeg's theme. */
  theme: FrameTheme
  /** Codeg's interface language, e.g. `zh-CN`. */
  locale: string
  /** The workspace folder the window shows, if any. */
  workspace?: FrameWorkspace | null
  /** The conversation the window shows, if any. */
  conversation?: FrameConversation | null
}

/** Codeg's theme, for the panel to match. */
export interface FrameTheme {
  /** Light or dark. */
  mode: ThemeMode
  /** Codeg's CSS custom properties and their current values, e.g. `{"--background": "oklch(1 0 0)"}`. */
  variables: {
    [k: string]: string
  }
}

/** Light or dark. */
export type ThemeMode = "light" | "dark"

/** A workspace folder, as a frame sees it. */
export interface FrameWorkspace {
  /** The folder's id. */
  folderId: string
  /** Its display name. */
  name: string
  /** Its absolute path on the backend's machine. */
  path: string
}

/** A conversation, as a frame sees it. */
export interface FrameConversation {
  /** The conversation's id. */
  conversationId: string
  /** Its title, once it has one. */
  title?: string | null
}

/**
 * Params of `frame/request`: `codeg.request(name, input)` in the frame. The host forwards it to
 * the extension's process as `panel/request` for this panel; the process's result (or error) is
 * the response.
 */
export interface FrameRequestParams {
  /** The request's name, chosen by the extension. */
  name: string
  /** The request's input. */
  input?: unknown
}

/** Params of `frame/resize`: the height the frame's content needs. */
export interface FrameResizeParams {
  /**
   * The content's height in CSS pixels (0..=10000); the host clamps it to what the panel
   * allows.
   */
  height: number
}

/** Params of `frame/revoked`: the port is about to close; calls on it fail from now on. */
export interface FrameRevokedParams {
  /** Why. */
  reason: FrameRevokeReason
}

/**
 * Why a frame's port was revoked: `deactivated` (disabled, updated, reloaded or removed),
 * `replaced` (the iframe is being rebuilt; a new one gets a new port), `closed` (panel closed).
 */
export type FrameRevokeReason = "deactivated" | "replaced" | "closed"

// ---- runtime.rs ----

/**
 * How an extension process runs (the `mode` of `initialize`). `migrate`: the process only
 * answers `settings/migrate`, sees no secret values, contributes nothing and may only call
 * `log` (and `settings/get`).
 */
export type RunMode = "normal" | "migrate"
