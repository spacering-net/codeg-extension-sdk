# @codeg/extension

The SDK for writing [Codeg](https://codeg.ai) extensions.

| Import | Runs in | What |
|---|---|---|
| `@codeg/extension` | the extension process (Node ≥ 20) | `defineExtension`, the `codeg` object (host API by namespace, hooks, events, commands, panels, tools, status bar, nav badge, settings, storage, secrets, log), errors, the generated wire types |
| `@codeg/extension/frame` | an iframe panel (browser) | the bridge to Codeg: handshake, `request(name, input)`, host API calls a frame may make, context updates, resize |
| `@codeg/extension/spec` | anywhere | json-render panel spec types and builders, Codeg's panel actions (`codeg.request`, `codeg.openConversation`, …) |
| `@codeg/extension/testing` | tests | `createTestHost()`: a fake Codeg that runs hooks, events, commands, panel requests and tools, fakes host methods and records calls |

Documentation lives in the Codeg docs, under "Extensions".

> Work in progress. Not published yet. The function bodies are being
> written; the API below is the one they implement.

## Example

```ts
// src/index.ts, bundled to dist/index.js (the manifest's runtime.main)
import { defineExtension } from "@codeg/extension"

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

Every host method takes its params object and an optional
`{ signal, timeoutMs }`; aborting sends `$/cancelRequest`. Failures reject
with a `CodegError` whose `code` is one of `ErrorCode` (`CapabilityDenied`,
`InvalidState`, …).

## Package layout

```
src/index.ts             @codeg/extension
src/extension.ts         defineExtension and the codeg object's types
src/errors.ts            CodegError, ErrorCode
src/frame/index.ts       @codeg/extension/frame
src/spec/index.ts        @codeg/extension/spec
src/testing/index.ts     @codeg/extension/testing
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
`src-tauri/crates/codeg-extension/schema/`. This package pins one Codeg
commit or tag:

```bash
pnpm run sync-schema --repo /path/to/codeg --ref <tag or commit>          # update schema/ and src/generated/
pnpm run sync-schema --repo /path/to/codeg --ref <tag or commit> --check  # verify (CI)
```

The script reads with `git show <commit>:…`, so the checkout's working tree
does not matter. It copies every `*.schema.json`, the test vectors and the
protocol and frame samples into `schema/`, regenerates `src/generated/`, and
records the commit in `schema/SOURCE.json`.

Versions: the SDK's major version is the host API major version (`api: 1`);
its minor version follows the method table's `since`.

## Scripts

| Script | What |
|---|---|
| `pnpm run build` | `tsc` to `dist/` (ESM + `.d.ts`) |
| `pnpm run typecheck` | `tsc --noEmit` over sources, tests and scripts |
| `pnpm test` | vitest |
| `pnpm run sync-schema` | see above |
| `pnpm run ci` | typecheck, test, build |

Releases: pushing a `v<version>` tag publishes to npm (`.github/workflows/release.yml`, needs the `NPM_TOKEN` secret).

## License

MIT
