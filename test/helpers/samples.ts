import { readFileSync, readdirSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

/**
 * The contract's samples, as `sync-schema` copies them into `schema/samples/`
 * (byte for byte from codeg's `crates/codeg-extension/schema/samples/`).
 */
export const SAMPLES_DIR = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "schema",
  "samples"
)

/** The sample files whose names start with `prefix`, sorted. */
export function sampleNames(prefix: string): string[] {
  return readdirSync(SAMPLES_DIR)
    .filter((name) => name.startsWith(prefix) && name.endsWith(".json"))
    .sort()
}

/** A sample's text, exactly as committed. */
export function sampleText(name: string): string {
  return readFileSync(join(SAMPLES_DIR, name), "utf8")
}

/** A sample, parsed. */
export function sample(name: string): unknown {
  return JSON.parse(sampleText(name)) as unknown
}
