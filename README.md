# @spacering-net/codeg-extension

The SDK for writing [Codeg](https://codeg.ai) extensions.

| Import                     | Runs in                           | What                                                                                                                                                                                                          |
| -------------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@spacering-net/codeg-extension`         | the extension process (Node ≥ 20) | `defineExtension`, the `codeg` object (host API by namespace, hooks, events, commands, panels, tools, mount points, status bar, nav badge, settings, storage, secrets, log), errors, the generated wire types |
| `@spacering-net/codeg-extension/frame`   | an iframe panel (browser)         | the bridge to Codeg: handshake, `request(name, input)`, host API calls a frame may make, context updates, resize                                                                                              |
| `@spacering-net/codeg-extension/spec`    | anywhere                          | json-render panel spec types and builders, Codeg's panel actions (`codeg.request`, `codeg.openConversation`, …)                                                                                               |
| `@spacering-net/codeg-extension/testing` | tests                             | `createTestHost()`: a fake Codeg that runs hooks, events, commands, panel requests and tools, fakes host methods and records calls                                                                            |

Documentation lives in the Codeg docs, under "Extensions".

> Not published yet.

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

While a hook runs, only read-only methods, `log`, `notify/*`, `ui/*`,
`storage/*`, `settings/get` and `secrets/*` may be called; anything else fails
with `invalid_state`. Return the hook's result first, then call.
`permission.request` decisions use the Agent Client Protocol's spelling:
`allow_once`, `allow_always`, `reject_once`, `reject_always` (or `ask`).
Fields a hook does not take are dropped (and logged); a field it takes with
the wrong shape (such as `decision: "deny"`) makes the hook fail, and Codeg
applies the hook's `onError`.

Every host method takes its params object and an optional
`{ signal, timeoutMs }`; aborting sends `$/cancelRequest`. Failures reject
with a `CodegError` whose `code` is one of `ErrorCode` (`CapabilityDenied`,
`InvalidState`, …).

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
import { element, item, request, spec, state } from "@spacering-net/codeg-extension/spec"

const board = spec("list", {
  list: { ...element("Stack", {}, ["row"]), repeat: { statePath: "/issues" } },
  row: {
    ...element("Button", { label: item("title") }),
    on: { press: request("open", { key: item("key") }) },
  },
})
codeg.panels.post("board", { spec: board, state: { "/issues": [] } })
```

```ts
// An iframe panel (ui: "frame"), bundled into the panel's HTML.
import { connect } from "@spacering-net/codeg-extension/frame"

const codeg = await connect()
const issues = await codeg.request("list", { project: "PROJ" })
codeg.onContext((context) => console.log(context.locale))
codeg.autoResize()
```

`autoResize()` follows the height of the page's `<body>`, growing and
shrinking with it, so keep the body at its natural height (no
`height: 100%` or `vh` sizes on it); pass an element to follow that one
instead. While it follows, the page's root element reserves the room of a
vertical scrollbar (`scrollbar-gutter: stable`), so a scrollbar coming or
going does not change the height it asks for.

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
src/internal/            the JSON-RPC connection and runtime (not exported)
src/generated/           generated from Codeg's schemas: never edit
  types.ts               every wire type (named as in Codeg's Rust source)
  meta.ts                method table, protocol methods, hooks, events, frame constants
  host-api.ts            one interface per host API namespace
schema/                  the schemas and test data the types were generated from
  SOURCE.json            which Codeg commit they came from
scripts/sync-schema.ts   the generator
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

Versions: the SDK's major version is the host API major version (`api: 1`);
its minor version follows the method table's `since`.

## Scripts

| Script                 | What                                           |
| ---------------------- | ---------------------------------------------- |
| `pnpm run build`       | `tsc` to `dist/` (ESM + `.d.ts`)               |
| `pnpm run typecheck`   | `tsc --noEmit` over sources, tests and scripts |
| `pnpm test`            | vitest                                         |
| `pnpm run sync-schema` | see above                                      |
| `pnpm run ci`          | typecheck, test, build                         |

Releases: pushing a `v<version>` tag publishes to npm (`.github/workflows/release.yml`, needs the `NPM_TOKEN` secret).

## License

MIT
