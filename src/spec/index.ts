/**
 * `@spacering-net/codeg-extension/spec`: types and helpers for declarative panels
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

import type {
  PanelPlacement,
  PanelPost,
  PanelStatePatch,
} from "../generated/types.js"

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

/** A literal, a value read from state, or a field of the current repeat item. */
export type DynamicValue<T = unknown> = T | StateRef | ItemRef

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
  /**
   * Opens one of the extension's own panels in the Codeg window (API 1.2);
   * an iframe panel gets `launch` as its context's `launch.data`. Only when
   * pressed: Codeg refuses it from a `watch` or a follow-up action.
   */
  launchPanel: "codeg.launchPanel",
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
  "codeg.launchPanel": {
    /** The panel's `id` in this extension's manifest. */
    panel: DynamicValue<string>
    /** Where to open it (one of its placements); default: its first one. */
    placement?: DynamicValue<PanelPlacement>
    /** Handed to an iframe panel as `context.launch.data` (at most 4 KB as JSON). */
    launch?: DynamicValue
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** `{ $state: path }`. */
export function state(path: string): StateRef {
  return { $state: path }
}

/** `{ $bindState: path }`. */
export function bindState(path: string): BindStateRef {
  return { $bindState: path }
}

/** `{ $item: field }`. */
export function item(field?: string): ItemRef {
  return { $item: field ?? "" }
}

/** One element. */
export function element<P extends Record<string, unknown>>(
  type: KnownComponent | (string & {}),
  props: P,
  children?: string[]
): UIElement<P> {
  return children === undefined
    ? { type, props }
    : { type, props, children: [...children] }
}

/** An action binding for one of Codeg's actions. */
export function hostAction<A extends HostActionName>(
  name: A,
  params: HostActionParams[A],
  extra?: Omit<ActionBinding, "action" | "params">
): ActionBinding {
  const bound: Record<string, DynamicValue> = {}
  for (const [key, value] of Object.entries(
    params as unknown as Record<string, DynamicValue>
  )) {
    if (value !== undefined) bound[key] = value
  }
  return { ...extra, action: name, params: bound }
}

/** `codeg.request`: an action that sends a named request to the process. */
export function request(
  name: string,
  input?: DynamicValue,
  extra?: Omit<ActionBinding, "action" | "params">
): ActionBinding {
  return hostAction(
    HostAction.request,
    input === undefined ? { name } : { name, input },
    extra
  )
}

/** Throws unless `spec` has its root and every child key, and no cycle. */
function checkSpec(root: string, elements: Record<string, UIElement>): void {
  const has = (key: string): boolean => Object.hasOwn(elements, key)
  if (!has(root)) {
    throw new Error(`the spec's root element "${root}" is missing`)
  }
  const childrenOf = (key: string): string[] => {
    const el = elements[key]
    if (el === undefined) return []
    const keys = [...(el.children ?? [])]
    for (const slot of Object.values(el.slots ?? {})) keys.push(...slot)
    return keys
  }
  for (const key of Object.keys(elements)) {
    for (const child of childrenOf(key)) {
      if (!has(child)) {
        throw new Error(
          `element "${key}" names child "${child}", which is not in the spec`
        )
      }
    }
  }
  // Depth-first search over every element: grey = on the current path.
  const colour = new Map<string, "grey" | "black">()
  const visit = (key: string, path: string[]): void => {
    const seen = colour.get(key)
    if (seen === "black") return
    if (seen === "grey") {
      const start = path.indexOf(key)
      throw new Error(
        `the spec's children form a cycle: ${[...path.slice(start), key].join(" → ")}`
      )
    }
    colour.set(key, "grey")
    path.push(key)
    for (const child of childrenOf(key)) visit(child, path)
    path.pop()
    colour.set(key, "black")
  }
  for (const key of Object.keys(elements)) visit(key, [])
}

/** Assembles a spec; throws if `root` or a child key is missing, or children form a cycle. */
export function spec(
  root: string,
  elements: Record<string, UIElement>,
  initialState?: Record<string, unknown>
): Spec {
  checkSpec(root, elements)
  return initialState === undefined
    ? { root, elements: { ...elements } }
    : { root, elements: { ...elements }, state: initialState }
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
  const elements: Record<string, UIElement> = {}
  let initial: Record<string, unknown> | undefined
  const builder: SpecBuilder = {
    add(key: string, el: UIElement): SpecBuilder {
      Object.defineProperty(elements, key, {
        value: el,
        enumerable: true,
        configurable: true,
        writable: true,
      })
      return builder
    },
    state(value: Record<string, unknown>): SpecBuilder {
      initial = value
      return builder
    },
    build(root: string): Spec {
      return spec(root, elements, initial)
    },
  }
  return builder
}

/** Path segments that would reach an object's prototype. */
const FORBIDDEN_SEGMENTS = new Set(["__proto__", "constructor", "prototype"])

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
}

/** Throws when a value (deeply) has its own `__proto__` key. */
function checkValue(pointer: string, value: unknown, seen: Set<object>): void {
  if (value === null || typeof value !== "object") return
  if (seen.has(value)) return
  seen.add(value)
  if (Array.isArray(value)) {
    for (const entry of value) checkValue(pointer, entry, seen)
    return
  }
  if (Object.hasOwn(value, "__proto__")) {
    throw new Error(
      `the value for "${pointer}" has a "__proto__" key, which a panel's state cannot hold`
    )
  }
  for (const entry of Object.values(value)) checkValue(pointer, entry, seen)
}

/**
 * A state patch: JSON Pointer → value. `""` replaces the whole state; no
 * pointer may pass through `__proto__`, `constructor` or `prototype`.
 */
export function statePatch(entries: Record<string, unknown>): PanelStatePatch {
  const patch: PanelStatePatch = {}
  for (const [pointer, value] of Object.entries(entries)) {
    if (pointer === "") {
      if (!isPlainObject(value)) {
        throw new Error(
          'the pointer "" replaces the whole state, so its value must be an object'
        )
      }
    } else {
      if (!pointer.startsWith("/")) {
        throw new Error(
          `"${pointer}" is not a JSON Pointer (it must be "" or start with "/")`
        )
      }
      for (const raw of pointer.slice(1).split("/")) {
        const segment = raw.replaceAll("~1", "/").replaceAll("~0", "~")
        if (FORBIDDEN_SEGMENTS.has(segment)) {
          throw new Error(
            `the pointer "${pointer}" passes through "${segment}", which a panel's state cannot be written through`
          )
        }
      }
    }
    checkValue(pointer, value, new Set())
    patch[pointer] = value
  }
  return patch
}

/** The `ui/panelPost` params for a panel (what `codeg.panels.post` sends). */
export function panelPost(
  panel: string,
  update: { spec?: Spec; state?: PanelStatePatch }
): PanelPost {
  const post: PanelPost = { panel }
  if (update.spec !== undefined) {
    checkSpec(update.spec.root, update.spec.elements)
    post.spec = update.spec
  }
  if (update.state !== undefined) post.state = statePatch(update.state)
  return post
}
