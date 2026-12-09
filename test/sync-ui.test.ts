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

import {
  COMPONENTS,
  rewriteImports,
  syncUi,
  SyncUiError,
  THEME_BEGIN,
  THEME_END,
  themeSection,
  topLevelBlocks,
} from "../scripts/sync-ui.js"

// A throwaway git repository standing in for codeg, and a throwaway package
// root; the real codeg checkout and this package are never touched.

const GLOBALS = `@import "tailwindcss";
@custom-variant dark (&:is(.dark *));

:root {
  --font-sans: "Inter Variable", sans-serif;
  font-size: 16px;
  --radius: 0.625rem;
}
:root:not([data-theme]) {
  --background: white;
}
:root:not([data-theme]).dark {
  --background: black;
}
/* a comment { with braces } and an apostrophe's */
:root {
  --tone-success: green;
  content: "}";
}
.dark {
  --tone-success: lime;
}
@theme inline {
  --color-background: var(--background);
}
@utility text-2xs {
  font-size: 0.6875rem;
}
@utility text-3xs {
  font-size: 0.625rem;
}
`

const SECTION = `${THEME_BEGIN}
@custom-variant dark (&:is(.dark *));

@theme inline {
  --color-background: var(--background);
}

@utility text-2xs {
  font-size: 0.6875rem;
}
@utility text-3xs {
  font-size: 0.625rem;
}

:root {
  --font-sans: "Inter Variable", sans-serif;
  --radius: 0.625rem;
}

:root:not([data-theme]) {
  --background: white;
}

:root:not([data-theme]).dark {
  --background: black;
}

:root {
  --tone-success: green;
  content: "}";
}

.dark {
  --tone-success: lime;
}
${THEME_END}`

const POPOVER = `import { guard } from "@/hooks/guard"
import { cn } from "@/lib/utils"
export const popover = [guard, cn]
`

const POPOVER_PATCH = `--- a/popover.tsx
+++ b/popover.tsx
@@ -1,3 +1,2 @@
-import { guard } from "@/hooks/guard"
 import { cn } from "../lib/utils.js"
-export const popover = [guard, cn]
+export const popover = [cn]
`

let scratch = ""

function git(repo: string, ...args: string[]): string {
  return execFileSync(
    "git",
    [
      "-C",
      repo,
      "-c",
      "user.name=sync-ui test",
      "-c",
      "user.email=sync-ui@test.invalid",
      "-c",
      "commit.gpgsign=false",
      ...args,
    ],
    { stdio: ["ignore", "pipe", "pipe"] }
  )
    .toString("utf8")
    .trim()
}

function write(root: string, path: string, text: string): void {
  const full = join(root, path)
  mkdirSync(dirname(full), { recursive: true })
  writeFileSync(full, text)
}

/** A codeg stand-in with every listed component; returns it and its commit. */
function codegRepo(overrides: Record<string, string> = {}): {
  repo: string
  head: string
} {
  const repo = join(scratch, "codeg")
  mkdirSync(repo, { recursive: true })
  git(repo, "init", "-q")
  const files: Record<string, string> = { "src/app/globals.css": GLOBALS }
  for (const name of COMPONENTS) {
    files[`src/components/ui/${name}.tsx`] =
      `import { cn } from "@/lib/utils"\nexport const component = cn\n`
  }
  files["src/components/ui/dialog.tsx"] =
    `import { Button } from "@/components/ui/button"\nimport { cn } from "@/lib/utils"\nexport const dialog = [Button, cn]\n`
  files["src/components/ui/popover.tsx"] = POPOVER
  Object.assign(files, overrides)
  for (const [path, text] of Object.entries(files)) write(repo, path, text)
  git(repo, "add", "-A")
  git(repo, "commit", "-q", "-m", "codeg")
  return { repo, head: git(repo, "rev-parse", "HEAD") }
}

/** A package root with theme.css and the popover's patch. */
function packageRoot(): string {
  const root = join(scratch, "sdk")
  write(
    root,
    "src/ui/theme.css",
    `/* own */\n${THEME_BEGIN}\nold\n${THEME_END}\n.own {}\n`
  )
  write(root, "scripts/ui-patches/popover.patch", POPOVER_PATCH)
  return root
}

beforeEach(() => {
  scratch = mkdtempSync(join(tmpdir(), "codeg-sync-ui-test-"))
  vi.spyOn(console, "log").mockImplementation(() => undefined)
  vi.spyOn(console, "error").mockImplementation(() => undefined)
})

afterEach(() => {
  vi.restoreAllMocks()
  rmSync(scratch, { recursive: true, force: true })
})

describe("rewriteImports", () => {
  it("points utils and listed components at the kit, and leaves the rest", () => {
    const source = [
      'import { cn } from "@/lib/utils"',
      'import { Button } from "@/components/ui/button"',
      'import { ScrollArea } from "@/components/ui/scroll-area"',
      'import { x } from "@/lib/browser/native-surface-occlusion"',
    ].join("\n")
    expect(rewriteImports(source)).toBe(
      [
        'import { cn } from "../lib/utils.js"',
        'import { Button } from "./button.js"',
        'import { ScrollArea } from "@/components/ui/scroll-area"',
        'import { x } from "@/lib/browser/native-surface-occlusion"',
      ].join("\n")
    )
  })
})

describe("themeSection", () => {
  it("takes the theme, the utilities and the default tokens from globals.css", () => {
    expect(themeSection(GLOBALS)).toBe(SECTION)
  })

  it("reads top-level blocks past comments and strings", () => {
    expect(
      topLevelBlocks('/* x { */ a { b: "}" } @media x { c { d: e } }')
    ).toEqual([
      { prelude: "a", body: ' b: "}" ' },
      { prelude: "@media x", body: " c { d: e } " },
    ])
  })

  it("fails when a block is missing", () => {
    expect(() => themeSection(GLOBALS.replace("@theme inline", "@theme"))).toThrow(
      SyncUiError
    )
  })
})

describe("syncUi", () => {
  it("writes the components, patched, the theme section and SOURCE.json", () => {
    const { repo, head } = codegRepo()
    const root = packageRoot()
    expect(syncUi({ repo, ref: head, root })).toBe(0)

    const components = join(root, "src", "ui", "components")
    const button = readFileSync(join(components, "button.tsx"), "utf8")
    expect(button).toMatch(/^\/\/ GENERATED by scripts\/sync-ui\.ts/)
    expect(button).toContain('import { cn } from "../lib/utils.js"')
    expect(readFileSync(join(components, "dialog.tsx"), "utf8")).toContain(
      'import { Button } from "./button.js"'
    )
    const popover = readFileSync(join(components, "popover.tsx"), "utf8")
    expect(popover).not.toContain("@/")
    expect(popover).toContain("export const popover = [cn]")

    expect(readFileSync(join(root, "src", "ui", "theme.css"), "utf8")).toBe(
      `/* own */\n${SECTION}\n.own {}\n`
    )
    const source = JSON.parse(
      readFileSync(join(root, "src", "ui", "SOURCE.json"), "utf8")
    ) as { commit: string; patched: string[] }
    expect(source.commit).toBe(head)
    expect(source.patched).toEqual(["popover"])

    expect(syncUi({ repo, ref: head, root, check: true })).toBe(0)
  })

  it("--check reports a changed component, the theme and stale files", () => {
    const { repo, head } = codegRepo()
    const root = packageRoot()
    syncUi({ repo, ref: head, root })
    const components = join(root, "src", "ui", "components")
    writeFileSync(join(components, "badge.tsx"), "edited\n")
    writeFileSync(join(components, "stale.tsx"), "\n")
    // The kit's own components are not stale.
    writeFileSync(join(components, "table.tsx"), "\n")
    expect(syncUi({ repo, ref: head, root, check: true })).toBe(1)
    const reported = vi
      .mocked(console.error)
      .mock.calls.map((call) => String(call[0]))
    expect(reported.some((line) => line.includes("badge.tsx"))).toBe(true)
    expect(reported.some((line) => line.includes("stale.tsx"))).toBe(true)
    expect(reported.some((line) => line.includes("table.tsx"))).toBe(false)

    syncUi({ repo, ref: head, root })
    expect(existsSync(join(components, "stale.tsx"))).toBe(false)
    expect(existsSync(join(components, "table.tsx"))).toBe(true)
  })

  it("fails when a component still imports from Codeg", () => {
    const { repo, head } = codegRepo({
      "src/components/ui/badge.tsx": `import { x } from "@/lib/x"\nexport const badge = x\n`,
    })
    expect(() => syncUi({ repo, ref: head, root: packageRoot() })).toThrow(
      /badge\.tsx still imports from Codeg/
    )
  })

  it("fails when a patch no longer applies", () => {
    const { repo, head } = codegRepo({
      "src/components/ui/popover.tsx": `export const changed = 1\n`,
    })
    expect(() => syncUi({ repo, ref: head, root: packageRoot() })).toThrow(
      /popover\.patch no longer applies/
    )
  })

  it("fails for an unknown commit", () => {
    const { repo } = codegRepo()
    expect(() =>
      syncUi({ repo, ref: "0".repeat(40), root: packageRoot() })
    ).toThrow(SyncUiError)
  })
})
