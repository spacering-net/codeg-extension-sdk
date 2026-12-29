# @spacering-net/codeg-extension

[![npm version](https://img.shields.io/npm/v/@spacering-net/codeg-extension)](https://www.npmjs.com/package/@spacering-net/codeg-extension)
[![npm monthly downloads](https://img.shields.io/npm/dm/@spacering-net/codeg-extension)](https://www.npmjs.com/package/@spacering-net/codeg-extension)
[![CI status](https://github.com/spacering-net/codeg-extension-sdk/actions/workflows/ci.yml/badge.svg)](https://github.com/spacering-net/codeg-extension-sdk/actions/workflows/ci.yml)

The SDK for writing [Codeg](https://github.com/spacering-net/codeg) extensions.
Published on npm as
[`@spacering-net/codeg-extension`](https://www.npmjs.com/package/@spacering-net/codeg-extension).

| Import                                   | Runs in                           | What                                                                                                                                                                                                                                          |
| ---------------------------------------- | --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@spacering-net/codeg-extension`         | the extension process (Node ≥ 20) | `defineExtension`, the `codeg` object (host API by namespace, hooks, events, commands, panels, tools, mount points, status bar, nav badge, settings, storage, secrets, log), errors, the generated wire types                                 |
| `@spacering-net/codeg-extension/frame`   | an iframe panel (browser)         | the bridge to Codeg: handshake, `request(name, input)`, host API calls a frame may make, window methods (`ui/openUrl`, `ui/open`, `ui/launchPanel`, `ui/setPageAction`), context updates (theme, locale, launch), page header actions, resize |
| `@spacering-net/codeg-extension/spec`    | anywhere                          | json-render panel spec types and builders, Codeg's panel actions (`codeg.request`, `codeg.openConversation`, `codeg.launchPanel`, …)                                                                                                          |
| `@spacering-net/codeg-extension/testing` | tests                             | `createTestHost()`: a fake Codeg that runs hooks, events, commands, panel requests and tools, fakes host methods and records calls                                                                                                            |
| `@spacering-net/codeg-extension/ui`      | an iframe panel (React 19)        | Codeg's own UI components (Button, Select, Dialog, Drawer, Command, Table, …) and `cn`; `ui/markdown`: Markdown as Codeg shows it; `ui/styles.css`, `ui/theme.css`                                                                            |

Documentation lives in the Codeg docs, under "Extensions".

## Install

```bash
npm install @spacering-net/codeg-extension
```

React 19 (`react`, `react-dom`) is an optional peer dependency, needed only
for the UI kit (`/ui`).

| SDK   | Host API | Codeg           |
| ----- | -------- | --------------- |
| 1.7.x | 1.7      | 0.61.0          |
| 1.6.x | 1.6      | 0.59.0 or later |
| 1.5.x | 1.5      | 0.57.0 or later |
| 1.4.x | 1.4      | 0.54.0 or later |
| 1.3.x | 1.3      | 0.54.0 or later |
| 1.2.x | 1.2      | 0.54.0 or later |
| 1.1.x | 1.1      | 0.54.0 or later |
| 1.0.x | 1.0      | 0.54.0 or later |

Extensions are new in Codeg 0.54.0, which serves host API 1.4; Codeg 0.57.0
serves host API 1.5, and Codeg 0.59.0 host API 1.6.

## Example

```ts
// src/index.ts, bundled to dist/index.js (the manifest's runtime.main)
import { defineExtension } from "@spacering-net/codeg-extension"

export default defineExtension({
  activate(codeg) {
    codeg.hooks.on("permission.request", (input) => {
      const command = JSON.stringify(input.toolCall.rawInput ?? "")
      if (/\brm\s+-rf\s+\//.test(command)) {
        return { decision: "reject_once", reason: "rm -rf / is blocked" }
      }
    })

    codeg.events.on("turn.completed", async (event) => {
      codeg.log.info("turn completed", { conversationId: event.conversationId })
    })

    codeg.panels.handle("board", {
      async load() {
        const { values } = await codeg.settings.get()
        return { project: values.project }
      },
    })

    codeg.statusBar.set("blocked-today", { text: "0 blocked", icon: "shield" })
  },
})
```

The process is started by Codeg with `node dist/index.js`; `defineExtension`
starts the JSON-RPC client on stdin/stdout by itself when Codeg sets
`CODEG_EXTENSION_ID`. Register every handler inside `activate`: when it
returns, the SDK tells Codeg what the process handles.

Codeg serves host requests once the handshake is complete, so do not await
one inside `activate`: start the work and let it finish later (a request
made during `activate` is sent as soon as the handshake completes).
`statusBar.set` and `nav.setBadge` called during `activate` go out with the
handshake and show right away.

Each `statusBar.set` replaces the item's whole state: `text` (at most 64
characters), `compactText` (at most 24, API 1.5: what a narrow status bar
shows instead of the icon alone), `icon`, `tone`, `tooltip`, `command` and
`hidden`. A status bar entry in the manifest can name one of the extension's
panels as its `popover` (API 1.5, `contributes.statusBar[].popover`): a click
then opens that panel in a popover above the item instead of running the
item's `command`. The panel can be of any `ui` and needs no placement of its
own. Codeg before 0.57.0 ignores `compactText` but refuses a manifest with a
`popover`, so an extension that declares one sets `"codeg": ">=0.57.0"`.

A hook handler, and whatever it starts until it returns, may only call
read-only methods, `log`, `notify/*`, `ui/*`, `storage/*`, `settings/get` and
`secrets/*`; anything else fails with `invalid_state`. Return the hook's
result first, then call. The rule applies per call: an event handler or a
command running while a hook runs calls as usual (the SDK tags each request a
hook handler makes, and Codeg honours the tag from host API 1.4; with SDK 1.3
and older, Codeg refuses those methods to the whole process while any hook
runs).
`permission.request` decisions use the Agent Client Protocol's spelling:
`allow_once`, `allow_always`, `reject_once`, `reject_always` (or `ask`).
Fields a hook does not take are dropped (and logged); a field it takes with
the wrong shape (such as `decision: "deny"`) makes the hook fail, and Codeg
applies the hook's `onError`.

Every host method takes its params object and an optional
`{ signal, timeoutMs }`; aborting sends `$/cancelRequest`. Failures reject
with a `CodegError` whose `code` is one of `ErrorCode` (`CapabilityDenied`,
`InvalidState`, …).

Limits: `storage/*` keeps at most 5 MB per extension, counting the bytes of
the keys and of the values' JSON together, and at most 10,000 keys; one value
is at most 256 KB. A `storage/set` past the 5 MB or the 10,000 keys fails with
`RateLimited` and changes nothing (one value over 256 KB: `InvalidParams`).
`notify/toast`, `notify/system` and `notify/channel` share one rate limit per
extension: a burst of 5, then 1 per second; past it a call fails with
`RateLimited`.

## Testing

```ts
import { describe, expect, it } from "vitest"
import { createTestHost } from "@spacering-net/codeg-extension/testing"
import extension from "../src/index.js"

describe("command guard", () => {
  it("rejects rm -rf /", async () => {
    const host = createTestHost({ grantedCapabilities: ["hooks:permission"] })
    await host.load(extension)
    const out = await host.runHook("permission.request", {
      agent: "claude_code",
      requestId: "r-1",
      toolCall: { kind: "execute", rawInput: { command: "rm -rf /" } },
      options: [{ optionId: "o1", name: "Reject", kind: "reject_once" }],
    })
    expect(out).toEqual({
      decision: "reject_once",
      reason: "rm -rf / is blocked",
    })
  })
})
```

The test host runs the real SDK runtime over an in-memory connection and
checks host calls like Codeg does (capabilities, the hook rule, migrate
mode). `storage/*`, `settings/get` and `secrets/*` work in memory; fake any
other method with `host.mock(method, valueOrFunction)`, and check calls with
`host.calls()`, `host.assertCalled(method, params)`.

## Panels

```ts
// A declarative panel's spec, built in the process and pushed to Codeg.
import {
  element,
  item,
  request,
  spec,
  state,
} from "@spacering-net/codeg-extension/spec"

const board = spec("list", {
  list: { ...element("Stack", {}, ["row"]), repeat: { statePath: "/issues" } },
  row: {
    ...element("Button", { label: item("title") }),
    on: { press: request("open", { key: item("key") }) },
  },
})
codeg.panels.post("board", { spec: board, state: { "/issues": [] } })
```

A declarative panel can follow the window: Codeg keeps a read-only
`/codeg/context` (`{ folderId, conversationId }`, both strings or `null`;
in chat mode `folderId` is `null`) in its state. It is set when the panel is
first shown and replaced once per switch of folder or conversation (not
while the panel is hidden), so a `watch` on it loads on appearance and on
every switch:

```ts
const current = spec("view", {
  view: {
    ...element("Text", { text: { $state: "/view/title" } }),
    watch: {
      "/codeg/context": {
        action: "codeg.request",
        params: { name: "load", resultPath: "/view" },
      },
    },
  },
})
```

```ts
// An iframe panel (ui: "frame"), bundled into the panel's HTML.
import {
  connect,
  type FrameContext,
} from "@spacering-net/codeg-extension/frame"

const codeg = await connect()
const issues = await codeg.request("list", { project: "PROJ" })
codeg.onContext((context) => console.log(context.locale))
codeg.autoResize()
```

Besides the host methods its extension holds the capabilities for, a frame
can `call` the window methods that the Codeg window answers itself
(`FRAME_WINDOW_METHODS`): `ui/openUrl {url}` (asks the user, resolves
`{opened}`), `ui/open {kind: "conversation" | "task" | "folder", id}` and
`ui/launchPanel {panel, placement?, launch?}` (one of the extension's own
panels), all API 1.2, and `ui/setPageAction` (API 1.3, below). `call` and `has` go by the `methods` list of `frame/ready`, so on an
older Codeg `has("ui/openUrl")` is `false` and the call fails with
`capability_denied`.

The frame of a mount point can also `call` its mount calls
(`FRAME_MOUNT_METHODS`, typed since SDK 1.4.2): a file viewer's panel reads the file with
`fileViewer/read {}` (→ `{path, content, revision, writable}`) and, when
`writable`, writes it with `fileViewer/write {content, baseRevision, save?}`
(→ `{revision}`; `conflict` when the file changed meanwhile); a timeline
item's panel reads its item with `timelineItem/read {}`. Codeg lists the
three in any mount frame and answers only its own kind's; in other frames
they fail with `capability_denied`.

```ts
const file = await codeg.call("fileViewer/read", {})
await codeg.call("fileViewer/write", {
  content: file.content.toUpperCase(),
  baseRevision: file.revision,
})
```

A panel opened with `ui/launchPanel` or the declarative `codeg.launchPanel`
action finds its `launch` value in `context.launch` (`{id, data}`): in the
first context when it opens, in a `frame/context` when it was open already.
Each launch has a new `id`; act on an `id` once.

Codeg unmounts a page as soon as the user leaves it and loads it again when
they come back, so keep what must last in `storage/*` or the process. With
`"keepPagesAlive": true` at the manifest's top level (API 1.6; at least one
panel needs the `page` placement) the extension's pages stay mounted, hidden:
their state is kept, their timers keep running and they keep using memory. It
is a default: the user can change it in the extension's settings, so a page
has to work either way. Codeg before 0.59.0 refuses a manifest with it, so
such an extension sets `"codeg": ">=0.59.0"`.

A panel with the `page` placement can declare up to three icon buttons that
Codeg draws in the window's top-right corner while it is shown as a page
(API 1.3, `contributes.panels[].actions`: `{id, title, icon, command?}`).
One with a `command` runs it; one without needs `ui: "frame"` and is sent to
the page's frame, which hears it with `onAction` and sets its badge,
disabled and busy state with `ui/setPageAction` (omitted fields keep
theirs; a badge of `0` or `null` removes it).

```ts
codeg.onAction((id) => {
  if (id === "refresh") void reload()
})
await codeg.call("ui/setPageAction", { id: "queue", badge: pending.length })
await codeg.call("ui/setPageAction", { id: "refresh", busy: true })
```

```ts
let handled: string | undefined
const onLaunch = (launch: FrameContext["launch"]) => {
  if (!launch || launch.id === handled) return
  handled = launch.id
  openIssue(launch.data)
}
onLaunch(codeg.context.launch)
codeg.onContext((context) => onLaunch(context.launch))
```

`connect()` applies Codeg's theme to the page (`applyTheme`): its CSS
variables, dark mode, the root font size from Codeg's zoom
(`16px × zoom / 100`, so `rem` sizes follow it; 16px when Codeg does not say),
a `data-ws-surface` attribute on `<html>` while Codeg's workspace
background is on, and the interface font's file when Codeg sends one
(`theme.font`: the interface font is one Codeg bundles), registered with
`FontFace` under its family so `--font-sans` finds it.

An extension theme may also paint components (`theme.decor`, API 1.7: frost on
buttons, a glow around menus). `connect()` puts those looks on the page with
the theme. The UI kit's components have them without doing anything; mark what
you draw yourself with `data-decor-part`: `button`, `field`, `menu`,
`menuItem`, `card` or `notice`:

```tsx
<div data-decor-part="card" className="rounded-2xl border bg-card">
  …
</div>
```

Give the page's outermost element no background of its own. `<body>` has
Codeg's from the kit, and is transparent while Codeg shows a scene or a
background image behind its panels.

`autoResize()` follows the height of the page's `<body>`, growing and
shrinking with it, so keep the body at its natural height (no
`height: 100%` or `vh` sizes on it); pass an element to follow that one
instead. While it follows, the page's root element reserves the room of a
vertical scrollbar (`scrollbar-gutter: stable`), so a scrollbar coming or
going does not change the height it asks for.

## UI kit

`@spacering-net/codeg-extension/ui` is Codeg's own components (from Codeg's
`src/components/ui/`, the same markup and Tailwind classes), so an iframe
panel looks like Codeg. React 19 is a peer dependency (optional: only panels
that use the kit need it).

```tsx
import { connect } from "@spacering-net/codeg-extension/frame"
import {
  Badge,
  Button,
  Card,
  CardContent,
} from "@spacering-net/codeg-extension/ui"
import { Markdown } from "@spacering-net/codeg-extension/ui/markdown"
import "@spacering-net/codeg-extension/ui/styles.css"

const codeg = await connect()

function Issue({ issue }: { issue: { key: string; body: string } }) {
  return (
    <Card>
      <CardContent>
        <Badge variant="secondary">{issue.key}</Badge>
        {/* A sandboxed panel cannot open links itself: Codeg opens them. */}
        <Markdown onOpenLink={(url) => void codeg.call("ui/openUrl", { url })}>
          {issue.body}
        </Markdown>
        <Button onClick={() => codeg.request("start", { key: issue.key })}>
          Start
        </Button>
      </CardContent>
    </Card>
  )
}
```

The CSS, one of:

- `ui/styles.css`: compiled. Tailwind's preflight, the theme and the
  classes the kit's components use, nothing more. The page's own layout is
  its own CSS.
- `ui/theme.css`: for a panel that runs Tailwind CSS v4 itself, and so can
  write its layout with Tailwind classes as Codeg does. It has the theme
  (Codeg's `@theme`, dark variant, shadcn's custom variants, default tokens,
  base styles, scrollbars), no preflight and no utilities; let Tailwind scan
  the kit's components too:

  ```css
  @import "tailwindcss";
  @import "tw-animate-css";
  @import "@spacering-net/codeg-extension/ui/theme.css";
  @source "../node_modules/@spacering-net/codeg-extension/dist/ui/components";
  ```

Fonts come from Codeg: when the interface font is one Codeg bundles (Inter,
Geist, …), Codeg sends its file with the theme (`theme.font`, Latin subset)
and `applyTheme` registers it, so `--font-sans` works in the iframe; a
system font the user picked is there already. CJK text falls back to the
system's fonts, as in Codeg.

Not in the kit: toasts (use Codeg's `notify/toast`), local storage (an iframe
panel has no same origin; use `storage/*`), overlay scrollbars (native ones,
drawn like Codeg's), a combobox (put a `Command` in a `Popover`).

`Markdown` renders GitHub-flavored Markdown (no raw HTML, no syntax
highlighting, math or diagrams). Images are drawn only from `data:` URLs;
any other image is a link. A sandboxed panel may not open a plain link:
pass `onOpenLink` to open it through Codeg.

## Mount points

The phase-two mount points that need data — tool renderers, slash
commands, attachment sources, workspace badges, new-workspace form items,
usage sources — reach the process as `contrib/request {kind, id, input}`.
Answer each with `codeg.contrib.handle(kind, id, handler)`; the input and
result are typed per kind (`ContribKinds`), and Codeg checks the result
against the kind's schema.

```ts
codeg.contrib.handle("slashCommand", "issue", (input) => ({
  kind: "insertText",
  text: `PROJ-${input.args.trim()}`,
}))
codeg.contrib.handle("attachmentSearch", "jira", async (input) => ({
  items: await searchIssues(input.query),
}))
```

`createTestHost()` sends one with `host.requestContrib(kind, id, input)`.

## Package layout

```
src/index.ts             @spacering-net/codeg-extension
src/extension.ts         defineExtension and the codeg object's types
src/errors.ts            CodegError, ErrorCode
src/frame/index.ts       @spacering-net/codeg-extension/frame
src/spec/index.ts        @spacering-net/codeg-extension/spec
src/testing/index.ts     @spacering-net/codeg-extension/testing
src/ui/index.ts          @spacering-net/codeg-extension/ui
src/ui/markdown.ts       @spacering-net/codeg-extension/ui/markdown
src/ui/components/       the components: synced from Codeg (never edit), plus table.tsx and markdown.tsx
src/ui/styles.css        Tailwind entry, compiled to dist/ui/styles.css
src/ui/theme.css         the theme (its sync-ui section is generated)
src/ui/SOURCE.json       which Codeg commit the components came from
src/internal/            the JSON-RPC connection and runtime (not exported)
src/generated/           generated from Codeg's schemas: never edit
  types.ts               every wire type (named as in Codeg's Rust source)
  meta.ts                method table, protocol methods, hooks, events, frame constants, window methods
  host-api.ts            one interface per host API namespace
schema/                  the schemas and test data the types were generated from
  SOURCE.json            which Codeg commit they came from
scripts/sync-schema.ts   the generator
scripts/sync-ui.ts       syncs src/ui from Codeg
scripts/ui-patches/      what the kit changes in Codeg's components
```

## Keeping in sync with Codeg

Codeg commits its extension contract under
`src-tauri/crates/codeg-extension/schema/` and tags each released contract
`ext-contract-v<N>`. This package pins one Codeg tag (or commit):

```bash
pnpm run sync-schema --repo /path/to/codeg --ref <tag or commit>          # update schema/ and src/generated/
pnpm run sync-schema --repo /path/to/codeg --ref <tag or commit> --check  # verify (CI)
```

The script reads with `git show <commit>:…`, so the checkout's working tree
does not matter. It copies every `*.schema.json`, the test vectors and the
protocol and frame samples into `schema/`, regenerates `src/generated/`, and
records Codeg's repository, the ref and its commit in `schema/SOURCE.json`.

The UI kit follows Codeg the same way:

```bash
pnpm run sync-ui --repo /path/to/codeg --ref <tag or commit>          # update src/ui/components, theme.css, SOURCE.json
pnpm run sync-ui --repo /path/to/codeg --ref <tag or commit> --check  # verify (CI)
```

It reads each listed component from Codeg's `src/components/ui/`, points
its imports at the kit, applies its patch in `scripts/ui-patches/` (dialog,
alert-dialog, dropdown-menu, popover and drawer: they lose what only Codeg's
window has, like overlay scrollbars, the built-in browser's occlusion and
window dragging), and regenerates the marked part of `src/ui/theme.css`
from Codeg's `src/app/globals.css`. When a patch no longer applies, update
it (`diff -u` of the rewritten and the patched file, paths `a/<name>.tsx`
and `b/<name>.tsx`).

Versions: the SDK's major version is the host API major version (`api: 1`);
its minor version follows the method table's `since`.

## Scripts

| Script                 | What                                           |
| ---------------------- | ---------------------------------------------- |
| `pnpm run build`       | `tsc` to `dist/` (ESM + `.d.ts`), then the CSS |
| `pnpm run typecheck`   | `tsc --noEmit` over sources, tests and scripts |
| `pnpm test`            | vitest                                         |
| `pnpm run sync-schema` | see above                                      |
| `pnpm run sync-ui`     | see above                                      |
| `pnpm run ci`          | typecheck, test, build                         |

Releases: pushing a `v<version>` tag publishes to npm (`.github/workflows/release.yml`, needs the `NPM_TOKEN` secret).

## License

MIT
