/**
 * `@spacering-net/codeg-extension/ui`: Codeg's own React components for
 * iframe panels, so a panel looks like the rest of Codeg.
 *
 * The components are Codeg's (`src/components/ui/`, synced by
 * `scripts/sync-ui.ts`), with the classes Codeg uses; their CSS is in
 * `@spacering-net/codeg-extension/ui/styles.css` (compiled), or comes from
 * your own Tailwind run with `ui/theme.css`. `connect()` from `/frame`
 * applies Codeg's theme (colors, dark mode, zoom, the workspace background,
 * the interface font) to the page.
 *
 * Markdown is in `@spacering-net/codeg-extension/ui/markdown`.
 */

export { cn } from "./lib/utils.js"

export * from "./components/alert-dialog.js"
export * from "./components/avatar.js"
export * from "./components/badge.js"
export * from "./components/button-group.js"
export * from "./components/button.js"
export * from "./components/card.js"
export * from "./components/checkbox.js"
export * from "./components/collapsible.js"
export * from "./components/command.js"
export * from "./components/dialog.js"
export * from "./components/drawer.js"
export * from "./components/dropdown-menu.js"
export * from "./components/empty.js"
export * from "./components/field.js"
export * from "./components/input-group.js"
export * from "./components/input.js"
export * from "./components/item.js"
export * from "./components/label.js"
export * from "./components/pagination.js"
export * from "./components/popover.js"
export * from "./components/progress.js"
export * from "./components/radio-group.js"
export * from "./components/select.js"
export * from "./components/separator.js"
export * from "./components/skeleton.js"
export * from "./components/switch.js"
export * from "./components/table.js"
export * from "./components/tabs.js"
export * from "./components/textarea.js"
export * from "./components/tooltip.js"
