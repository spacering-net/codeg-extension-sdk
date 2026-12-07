/**
 * `@codeg/extension/spec`: types and helpers for declarative panels
 * (`ui: "declarative"`), which Codeg renders with json-render 0.21.
 *
 * A spec is a flat map of elements and the key of the root one, optionally
 * with an initial state. It comes from the package (`panels/*.json`) or from
 * the process (`codeg.panels.post(panel, { spec, state })`). The component
 * catalog is every json-render shadcn component plus Codeg's charts.
 *
 * Actions: `codeg.request` calls the extension's process (`panel/request`),
 * the other `codeg.*` actions are done by Codeg itself, and json-render's
 * built-in actions (`setState`, …) work as usual.
 *
 * Styling: only Tailwind classes Codeg's own build already uses take effect.
 *
 * The types here mirror json-render's own (`@json-render/core` 0.21) so that
 * extensions need no dependency on it.
 */

import type { PanelPost, PanelStatePatch } from "../generated/types.js"
import { notImplemented } from "../internal/not-implemented.js"

export type {
  PanelPost,
  PanelSpec,
  PanelStatePatch,
} from "../generated/types.js"

// ---------------------------------------------------------------------------
// json-render 0.21's spec format
// ---------------------------------------------------------------------------

/** A value read from the panel's state by JSON Pointer: `{ $state: "/issues" }`. */
export interface StateRef {
  $state: string
}

/** A two-way binding to a state path (inputs write back): `{ $bindState: "/filter" }`. */
export interface BindStateRef {
  $bindState: string
}

/** A field of the current repeat item: `{ $item: "title" }` (`""` = the whole item). */
export interface ItemRef {
  $item: string
}

/** A literal, or a value read from state. */
export type DynamicValue<T = unknown> = T | StateRef

/** Comparison operators of a visibility condition (one per condition). */
export interface ComparisonOperators {
  eq?: unknown
  neq?: unknown
  gt?: number | StateRef
  gte?: number | StateRef
  lt?: number | StateRef
  lte?: number | StateRef
  not?: true
}

/** A visibility condition on state, a repeat item, or the repeat index. */
export type SingleCondition =
  | (StateRef & ComparisonOperators)
  | (ItemRef & ComparisonOperators)
  | ({ $index: true } & ComparisonOperators)

/** When an element shows. An array means all of them. */
export type VisibilityCondition =
  | boolean
  | SingleCondition
  | SingleCondition[]
  | { $and: VisibilityCondition[] }
  | { $or: VisibilityCondition[] }

/** A confirmation dialog shown before an action runs. */
export interface ActionConfirm {
  title: string
  message: string
  confirmLabel?: string
  cancelLabel?: string
  variant?: "default" | "danger"
}

/** What happens after an action succeeds. */
export type ActionOnSuccess =
  | { navigate: string }
  | { set: Record<string, unknown> }
  | { action: string; params?: Record<string, DynamicValue> }

/** What happens after an action fails. */
export type ActionOnError =
  | { set: Record<string, unknown> }
  | { action: string; params?: Record<string, DynamicValue> }

/** An event's action: `{ action, params?, confirm?, onSuccess?, onError? }`. */
export interface ActionBinding {
  action: string
  params?: Record<string, DynamicValue>
  confirm?: ActionConfirm
  onSuccess?: ActionOnSuccess
  onError?: ActionOnError
  preventDefault?: boolean
}

/** The components a declarative panel can use (json-render shadcn + Codeg's charts). */
export type KnownComponent =
  | "Accordion"
  | "Alert"
  | "Avatar"
  | "Badge"
  | "Button"
  | "ButtonGroup"
  | "Card"
  | "Carousel"
  | "Checkbox"
  | "Collapsible"
  | "Dialog"
  | "Drawer"
  | "DropdownMenu"
  | "Grid"
  | "Heading"
  | "Image"
  | "Input"
  | "Link"
  | "Pagination"
  | "Popover"
  | "Progress"
  | "Radio"
  | "Select"
  | "Separator"
  | "Skeleton"
  | "Slider"
  | "Spinner"
  | "Stack"
  | "Switch"
  | "Table"
  | "Tabs"
  | "Text"
  | "Textarea"
  | "Toggle"
  | "ToggleGroup"
  | "Tooltip"
  | "AreaChart"
  | "BarChart"
  | "LineChart"
  | "PieChart"
  | "RadarChart"
  | "RadialChart"
  | "ScatterChart"

/** One element of a spec. */
export interface UIElement<P = Record<string, unknown>> {
  /** The component. */
  type: KnownComponent | (string & {})
  /** Its props; values may be state refs. */
  props: P
  /** Keys of child elements. */
  children?: string[]
  /** Keys of elements in named slots. */
  slots?: Record<string, string[]>
  /** When it shows. */
  visible?: VisibilityCondition
  /** Event name (`press`, `change`, …) → action(s). */
  on?: Record<string, ActionBinding | ActionBinding[]>
  /** Repeats the children once per item of a state array. */
  repeat?: { statePath: string | ItemRef; key?: string }
  /** State path → action(s) run when the value there changes. */
  watch?: Record<string, ActionBinding | ActionBinding[]>
}

/** A json-render spec (the same shape as the wire type `PanelSpec`). */
export interface Spec {
  /** The key of the root element. */
  root: string
  /** The elements by key. */
  elements: Record<string, UIElement>
  /** The initial state the elements read and write. */
  state?: Record<string, unknown>
}

// ---------------------------------------------------------------------------
// Codeg's actions
// ---------------------------------------------------------------------------

/** The actions Codeg adds to json-render's built-in ones. */
export const HostAction = {
  /** Sends a named request to the extension's process (`panel/request`). */
  request: "codeg.request",
  /** Opens a conversation. */
  openConversation: "codeg.openConversation",
  /** Opens a workspace folder. */
  openFolder: "codeg.openFolder",
  /** Opens a board task. */
  openTask: "codeg.openTask",
  /** Fills the message box (does not send). */
  draftMessage: "codeg.draftMessage",
  /** Opens a URL in the system browser. */
  openUrl: "codeg.openUrl",
  /** Copies text to the clipboard. */
  copy: "codeg.copy",
} as const

/** The name of one of Codeg's actions. */
export type HostActionName = (typeof HostAction)[keyof typeof HostAction]

/** The params of each of Codeg's actions. */
export interface HostActionParams {
  "codeg.request": {
    /** The request's name; the process's panel handler gets it. */
    name: string
    /** The request's input. */
    input?: DynamicValue
    /** Where to write the result in the panel's state (JSON Pointer). */
    resultPath?: string
  }
  "codeg.openConversation": { conversationId: DynamicValue<string> }
  "codeg.openFolder": { folderId: DynamicValue<string> }
  "codeg.openTask": { taskId: DynamicValue<string> }
  "codeg.draftMessage": {
    text: DynamicValue<string>
    /** The conversation whose message box to fill; default: the current one. */
    conversationId?: DynamicValue<string>
  }
  "codeg.openUrl": { url: DynamicValue<string> }
  "codeg.copy": { text: DynamicValue<string> }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** `{ $state: path }`. */
export function state(path: string): StateRef {
  // NOT_IMPLEMENTED(SDK)
  throw notImplemented("SDK", path)
}

/** `{ $bindState: path }`. */
export function bindState(path: string): BindStateRef {
  // NOT_IMPLEMENTED(SDK)
  throw notImplemented("SDK", path)
}

/** `{ $item: field }`. */
export function item(field?: string): ItemRef {
  // NOT_IMPLEMENTED(SDK)
  throw notImplemented("SDK", field)
}

/** One element. */
export function element<P extends Record<string, unknown>>(
  type: KnownComponent | (string & {}),
  props: P,
  children?: string[]
): UIElement<P> {
  // NOT_IMPLEMENTED(SDK)
  throw notImplemented("SDK", type, props, children)
}

/** An action binding for one of Codeg's actions. */
export function hostAction<A extends HostActionName>(
  name: A,
  params: HostActionParams[A],
  extra?: Omit<ActionBinding, "action" | "params">
): ActionBinding {
  // NOT_IMPLEMENTED(SDK)
  throw notImplemented("SDK", name, params, extra)
}

/** `codeg.request`: an action that sends a named request to the process. */
export function request(
  name: string,
  input?: DynamicValue,
  extra?: Omit<ActionBinding, "action" | "params">
): ActionBinding {
  // NOT_IMPLEMENTED(SDK)
  throw notImplemented("SDK", name, input, extra)
}

/** Assembles a spec; throws if `root` or a child key is missing, or children form a cycle. */
export function spec(
  root: string,
  elements: Record<string, UIElement>,
  initialState?: Record<string, unknown>
): Spec {
  // NOT_IMPLEMENTED(SDK)
  throw notImplemented("SDK", root, elements, initialState)
}

/** Builds a spec element by element. */
export interface SpecBuilder {
  /** Adds an element under a key (replacing one with the same key). */
  add(key: string, element: UIElement): SpecBuilder
  /** Sets the initial state. */
  state(initial: Record<string, unknown>): SpecBuilder
  /** The spec, with `root` as its root (checked like {@link spec}). */
  build(root: string): Spec
}

/** Starts a {@link SpecBuilder}. */
export function createSpec(): SpecBuilder {
  // NOT_IMPLEMENTED(SDK)
  throw notImplemented("SDK")
}

/**
 * A state patch: JSON Pointer → value. `""` replaces the whole state; no
 * pointer may pass through `__proto__`, `constructor` or `prototype`.
 */
export function statePatch(entries: Record<string, unknown>): PanelStatePatch {
  // NOT_IMPLEMENTED(SDK)
  throw notImplemented("SDK", entries)
}

/** The `ui/panelPost` params for a panel (what `codeg.panels.post` sends). */
export function panelPost(
  panel: string,
  update: { spec?: Spec; state?: PanelStatePatch }
): PanelPost {
  // NOT_IMPLEMENTED(SDK)
  throw notImplemented("SDK", panel, update)
}
