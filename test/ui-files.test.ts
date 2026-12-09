import { execFileSync } from "node:child_process"
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs"
import { createRequire } from "node:module"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

import { describe, expect, it } from "vitest"

import { inlineShadcn, SHADCN_IMPORT } from "../scripts/build-ui-css.js"
import { THEME_BEGIN, THEME_END } from "../scripts/sync-ui.js"

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const UI = join(ROOT, "src", "ui")

function sourceFiles(dir: string): string[] {
  const out: string[] = []
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) out.push(...sourceFiles(path))
    else if (/\.tsx?$/.test(name)) out.push(path)
  }
  return out
}

describe("the UI kit's sources", () => {
  const files = sourceFiles(UI)

  it("are there", () => {
    expect(files.length).toBeGreaterThan(30)
  })

  // An iframe panel has no same origin (no localStorage) and may not open
  // windows; nothing of Codeg's own (`@/…`) may be left.
  for (const banned of ["localStorage", "window.open", "@/"]) {
    it(`do not use ${banned}`, () => {
      const users = files.filter((file) =>
        readFileSync(file, "utf8").includes(banned)
      )
      expect(users).toEqual([])
    })
  }
})

describe("the UI kit's CSS", () => {
  it("compiles with Codeg's radius scale, the dark variant and shadcn's variants", () => {
    const cli = join(ROOT, "node_modules", "@tailwindcss", "cli")
    const pkg = JSON.parse(readFileSync(join(cli, "package.json"), "utf8")) as {
      bin: string | Record<string, string>
    }
    const bin = typeof pkg.bin === "string" ? pkg.bin : pkg.bin.tailwindcss
    const dir = mkdtempSync(join(tmpdir(), "codeg-ui-css-"))
    try {
      const out = join(dir, "styles.css")
      execFileSync(
        process.execPath,
        [join(cli, bin), "-i", join(UI, "styles.css"), "-o", out],
        { cwd: ROOT, stdio: "pipe" }
      )
      const css = readFileSync(out, "utf8")
      // Card's rounded-2xl: Codeg's multiplied radius scale.
      expect(css).toMatch(/calc\(var\(--radius\)\s*\*\s*1\.8\)/)
      // `dark:` utilities of the components, on Codeg's dark variant.
      expect(css).toMatch(/:is\(\.dark \*\)/)
      // Tabs' `data-active:` (a shadcn custom variant).
      expect(css).toMatch(/data-state=("?)active\1/)
      // The default tokens and the workspace background's surfaces.
      expect(css).toContain("--radius: 0.625rem")
      expect(css).toContain("[data-ws-surface]")
      // Only what the components use: no utility nobody asked for.
      expect(css).not.toContain(".text-3xs")
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }, 60_000)

  it("theme.css has the section sync-ui writes", () => {
    const theme = readFileSync(join(UI, "theme.css"), "utf8")
    const begin = theme.indexOf(THEME_BEGIN)
    const end = theme.indexOf(THEME_END)
    expect(begin).toBeGreaterThan(-1)
    expect(end).toBeGreaterThan(begin)
    const section = theme.slice(begin, end)
    expect(section).toContain("@custom-variant dark (&:is(.dark *));")
    expect(section).toContain("--radius-sm: calc(var(--radius) * 0.6);")
    expect(section).toContain("@utility text-2xs")
    expect(section).toContain(":root:not([data-theme]).dark {")
  })

  it("theme.css ships with shadcn's CSS in place of its import", () => {
    const require = createRequire(import.meta.url)
    const shadcn = readFileSync(require.resolve("shadcn/tailwind.css"), "utf8")
    const theme = readFileSync(join(UI, "theme.css"), "utf8")
    expect(theme).toContain(SHADCN_IMPORT)
    const built = inlineShadcn(theme, shadcn)
    expect(built).not.toContain(SHADCN_IMPORT)
    expect(built).toContain("@custom-variant data-active")
    expect(built).toContain(THEME_BEGIN)
    expect(() => inlineShadcn("a {}", shadcn)).toThrow()
  })
})
