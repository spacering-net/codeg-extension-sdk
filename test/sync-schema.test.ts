import { execFileSync } from "node:child_process"
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { syncSchema } from "../scripts/sync-schema.js"

// A throwaway git repository with a tiny contract under codeg's schema
// directory; the real codeg checkout is never touched.

const SCHEMA_DIR = "src-tauri/crates/codeg-extension/schema"

const MANIFEST = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  title: "Manifest",
  type: "object",
  properties: { format: { type: "integer" } },
  required: ["format"],
  $defs: {
    LocalizedText: { type: "object", additionalProperties: { type: "string" } },
  },
}

const API = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $defs: {
    LogParams: {
      type: "object",
      properties: {
        level: { type: "string" },
        message: { type: "string" },
      },
      required: ["level", "message"],
    },
    EmptyParams: { type: "object" },
  },
  "x-codeg-api": { major: 1, minor: 0 },
  "x-codeg-errors": [{ code: -32601, name: "method_not_found" }],
  "x-codeg-methods": [
    {
      name: "log",
      kind: "notification",
      summary: "Writes a line to the extension's log.",
      capability: null,
      sideEffects: false,
      allowedInHook: true,
      allowedInMigration: true,
      surfaces: ["process"],
      since: 0,
      params: { $ref: "#/$defs/LogParams" },
    },
  ],
}

const PROTOCOL = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $defs: { EmptyParams: { type: "object" } },
  "x-codeg-protocol": {
    jsonrpc: "2.0",
    framing: "ndjson",
    maxMessageBytes: 4194304,
  },
  "x-codeg-methods": [
    {
      name: "exit",
      direction: "hostToExtension",
      kind: "notification",
      params: { $ref: "#/$defs/EmptyParams" },
    },
  ],
  "x-codeg-hooks": [],
  "x-codeg-events": [],
}

const FRAME = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $defs: {},
  "x-codeg-frame": {
    version: 1,
    bootstrapElementId: "codeg-frame-bootstrap",
    helloType: "codeg-frame-hello",
    maxHeight: 10000,
  },
  "x-codeg-methods": [],
  "x-codeg-host-methods": [],
}

let scratch = ""

function git(repo: string, ...args: string[]): string {
  return execFileSync(
    "git",
    [
      "-C",
      repo,
      "-c",
      "user.name=sync-schema test",
      "-c",
      "user.email=sync-schema@test.invalid",
      "-c",
      "commit.gpgsign=false",
      ...args,
    ],
    { stdio: ["ignore", "pipe", "pipe"] }
  )
    .toString("utf8")
    .trim()
}

function write(repo: string, path: string, text: string): void {
  const full = join(repo, path)
  mkdirSync(dirname(full), { recursive: true })
  writeFileSync(full, text)
}

/** Commits `files` (path → text) into `repo`; returns the commit. */
function commit(repo: string, files: Record<string, string>): string {
  for (const [path, text] of Object.entries(files)) write(repo, path, text)
  git(repo, "add", "-A")
  git(repo, "commit", "-q", "-m", "contract")
  return git(repo, "rev-parse", "HEAD")
}

/** A repository holding the tiny contract; returns it and its commit. */
function contractRepo(overrides: Record<string, unknown> = {}): {
  repo: string
  head: string
} {
  const repo = join(scratch, "codeg")
  mkdirSync(repo, { recursive: true })
  git(repo, "init", "-q")
  const docs: Record<string, unknown> = {
    "manifest.schema.json": MANIFEST,
    "api.schema.json": API,
    "protocol.schema.json": PROTOCOL,
    "frame.schema.json": FRAME,
    ...overrides,
  }
  const files: Record<string, string> = {
    [`${SCHEMA_DIR}/README.md`]: "# Contract\n",
    [`${SCHEMA_DIR}/tree-hash-vectors.json`]: "[]\n",
    [`${SCHEMA_DIR}/samples/protocol-exit.json`]:
      '{\n  "jsonrpc": "2.0",\n  "method": "exit"\n}\n',
    [`${SCHEMA_DIR}/samples/contrib-snapshot.json`]: "{}\n",
    [`${SCHEMA_DIR}/mcp-relay.fixture.json`]: "{}\n",
  }
  for (const [name, doc] of Object.entries(docs)) {
    files[`${SCHEMA_DIR}/${name}`] = `${JSON.stringify(doc, null, 2)}\n`
  }
  return { repo, head: commit(repo, files) }
}

beforeEach(() => {
  scratch = mkdtempSync(join(tmpdir(), "codeg-sync-schema-"))
  vi.spyOn(console, "log").mockImplementation(() => undefined)
  vi.spyOn(console, "error").mockImplementation(() => undefined)
})

afterEach(() => {
  vi.restoreAllMocks()
  rmSync(scratch, { recursive: true, force: true })
})

describe("sync-schema", () => {
  it("copies the schema files byte for byte from the given commit", async () => {
    const { repo, head } = contractRepo()
    const out = join(scratch, "sdk")
    await expect(syncSchema({ repo, ref: head, root: out })).resolves.toBe(0)
    for (const name of [
      "manifest.schema.json",
      "api.schema.json",
      "protocol.schema.json",
      "frame.schema.json",
      "tree-hash-vectors.json",
      "README.md",
      "samples/protocol-exit.json",
    ]) {
      expect(readFileSync(join(out, "schema", name)), name).toEqual(
        readFileSync(join(repo, SCHEMA_DIR, name))
      )
    }
    // What the SDK does not use stays behind.
    expect(existsSync(join(out, "schema", "mcp-relay.fixture.json"))).toBe(
      false
    )
    expect(
      existsSync(join(out, "schema", "samples", "contrib-snapshot.json"))
    ).toBe(false)
    const source = JSON.parse(
      readFileSync(join(out, "schema", "SOURCE.json"), "utf8")
    ) as { commit: string; ref: string; repo: string }
    // The repository, not the checkout's path on this machine.
    expect(source).toMatchObject({
      repo: "https://github.com/spacering-net/codeg",
      commit: head,
      ref: head,
    })
    for (const file of ["types.ts", "meta.ts", "host-api.ts"]) {
      expect(existsSync(join(out, "src", "generated", file)), file).toBe(true)
    }
    expect(
      readFileSync(join(out, "src", "generated", "meta.ts"), "utf8")
    ).toContain('name: "log"')
  }, 60_000)

  it("generates the same files twice from the same commit", async () => {
    const { repo, head } = contractRepo()
    const first = join(scratch, "first")
    const second = join(scratch, "second")
    await syncSchema({ repo, ref: head, root: first })
    await syncSchema({ repo, ref: head, root: second })
    for (const file of ["types.ts", "meta.ts", "host-api.ts"]) {
      expect(
        readFileSync(join(second, "src", "generated", file)),
        file
      ).toEqual(readFileSync(join(first, "src", "generated", file)))
    }
    // And a check right after a sync finds nothing to do.
    await expect(
      syncSchema({ repo, ref: head, root: first, check: true })
    ).resolves.toBe(0)
  }, 60_000)

  it("--check exits 1 when a generated file differs", async () => {
    const { repo, head } = contractRepo()
    const out = join(scratch, "sdk")
    await syncSchema({ repo, ref: head, root: out })
    const meta = join(out, "src", "generated", "meta.ts")
    writeFileSync(meta, `${readFileSync(meta, "utf8")}// edited by hand\n`)
    await expect(
      syncSchema({ repo, ref: head, root: out, check: true })
    ).resolves.toBe(1)
    // --check wrote nothing.
    expect(readFileSync(meta, "utf8")).toContain("// edited by hand")
  }, 60_000)

  it("--check exits 1 when SOURCE.json names another commit", async () => {
    const { repo, head } = contractRepo()
    const out = join(scratch, "sdk")
    await syncSchema({ repo, ref: head, root: out })
    // A later commit that changes nothing under the schema directory.
    const later = commit(repo, { "README.md": "codeg\n" })
    expect(later).not.toBe(head)
    await expect(
      syncSchema({ repo, ref: later, root: out, check: true })
    ).resolves.toBe(1)
    await expect(
      syncSchema({ repo, ref: head, root: out, check: true })
    ).resolves.toBe(0)
  }, 60_000)

  it("generates the window-method table from x-codeg-window-calls", async () => {
    const { repo, head } = contractRepo({
      "frame.schema.json": {
        ...FRAME,
        $defs: {
          OpenUrlParams: {
            type: "object",
            properties: { url: { type: "string" } },
            required: ["url"],
          },
          OpenUrlResult: {
            type: "object",
            properties: { opened: { type: "boolean" } },
            required: ["opened"],
          },
        },
        "x-codeg-window-calls": [
          {
            name: "ui/openUrl",
            direction: "frameToHost",
            kind: "request",
            summary: "Opens a URL.",
            since: 2,
            params: { $ref: "#/$defs/OpenUrlParams" },
            result: { $ref: "#/$defs/OpenUrlResult" },
          },
        ],
      },
    })
    const out = join(scratch, "sdk")
    await syncSchema({ repo, ref: head, root: out })
    const meta = readFileSync(join(out, "src", "generated", "meta.ts"), "utf8")
    expect(meta).toContain(
      [
        "export interface FrameWindowMethods {",
        "  /** Opens a URL. */",
        '  "ui/openUrl": {',
        '    kind: "request"',
        "    params: OpenUrlParams",
        "    result: OpenUrlResult",
        "  }",
        "}",
      ].join("\n")
    )
    expect(meta).toContain(
      'export const FRAME_WINDOW_METHODS = [\n  "ui/openUrl",\n] as const'
    )
    expect(meta).toMatch(/import type \{[^}]*\bOpenUrlParams,[^}]*\} from/)

    // A contract from before API 1.2 has none: an empty table.
    const older = contractRepo()
    await syncSchema({ repo: older.repo, ref: older.head, root: out })
    expect(
      readFileSync(join(out, "src", "generated", "meta.ts"), "utf8")
    ).toContain("export const FRAME_WINDOW_METHODS = [\n] as const")
  }, 60_000)

  it("refuses $defs with the same name and different schemas", async () => {
    const { repo, head } = contractRepo({
      "protocol.schema.json": {
        ...PROTOCOL,
        $defs: { EmptyParams: { type: "object", additionalProperties: false } },
      },
    })
    await expect(
      syncSchema({ repo, ref: head, root: join(scratch, "sdk") })
    ).rejects.toThrow(/\$defs\/EmptyParams differs/)
  }, 60_000)
})
