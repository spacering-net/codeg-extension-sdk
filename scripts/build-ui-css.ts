/**
 * The last step of `pnpm run build`: puts the UI kit's plain CSS files next
 * to the compiled `dist/ui/styles.css`.
 *
 * - `dist/ui/theme.css`: `src/ui/theme.css` with its
 *   `@import "shadcn/tailwind.css"` replaced by that file's content. shadcn
 *   is only a dev dependency here, so an extension importing theme.css into
 *   its own Tailwind run could not resolve the import.
 */

import { mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const PACKAGE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..")

/** The import `src/ui/theme.css` has, and the build inlines. */
export const SHADCN_IMPORT = '@import "shadcn/tailwind.css";'

/** `theme.css` with shadcn's Tailwind CSS (its custom variants, keyframes and utilities) in place of its import. */
export function inlineShadcn(theme: string, shadcn: string): string {
  const at = theme.indexOf(SHADCN_IMPORT)
  if (at === -1) throw new Error(`theme.css has no ${SHADCN_IMPORT}`)
  return (
    theme.slice(0, at) +
    `/* shadcn/tailwind.css */\n${shadcn.trimEnd()}\n/* end of shadcn/tailwind.css */` +
    theme.slice(at + SHADCN_IMPORT.length)
  )
}

/** Writes `theme.css` into `<outDir>` (default `dist/ui`). */
export function buildUiCss(outDir = join(PACKAGE_ROOT, "dist", "ui")): void {
  const require = createRequire(join(PACKAGE_ROOT, "package.json"))
  const shadcn = readFileSync(require.resolve("shadcn/tailwind.css"), "utf8")
  const theme = readFileSync(
    join(PACKAGE_ROOT, "src", "ui", "theme.css"),
    "utf8"
  )
  mkdirSync(outDir, { recursive: true })
  writeFileSync(join(outDir, "theme.css"), inlineShadcn(theme, shadcn))
}

/** Whether this module is the script being run (not imported by a test). */
function isEntryPoint(): boolean {
  const entry = process.argv[1]
  if (entry === undefined) return false
  try {
    return (
      realpathSync(resolve(entry)) ===
      realpathSync(fileURLToPath(import.meta.url))
    )
  } catch {
    return false
  }
}

if (isEntryPoint()) buildUiCss()
