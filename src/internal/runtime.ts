import type { Codeg, ExtensionDefinition, RunOptions } from "../extension.js"
import type { InitializeParams, InitializeResult } from "../generated/types.js"
import type { JsonRpcConnection } from "./rpc.js"
import { notImplemented } from "./not-implemented.js"

/**
 * The extension side of the process protocol: answers `initialize` (runs
 * `activate`, collects the registered handlers and the initial status bar
 * and badge values), dispatches `hook/run`, `command/invoke`,
 * `panel/request`, `tool/call`, `settings/migrate`, `event/deliver`,
 * `settings/changed`, handles `shutdown`/`exit`, and builds the {@link Codeg}
 * object whose host methods become requests on the connection.
 *
 * Shared with `@codeg/extension/testing`, which drives it over an in-memory
 * connection.
 */
export interface ExtensionRuntime {
  /** The `codeg` object, once `initialize` arrived. */
  readonly codeg: Codeg | undefined
  /** Runs the handshake's extension side. */
  initialize(params: InitializeParams): Promise<InitializeResult>
  /** Resolves when the process should exit. */
  readonly done: Promise<void>
}

/** Wires an extension definition to a connection. */
export function createRuntime(
  definition: ExtensionDefinition,
  connection: JsonRpcConnection,
  options?: RunOptions
): ExtensionRuntime {
  // NOT_IMPLEMENTED(SDK)
  throw notImplemented("SDK", definition, connection, options)
}

/** Runs an extension over stdin/stdout (or `options.transport`). */
export function runOverStdio(
  definition: ExtensionDefinition,
  options?: RunOptions
): Promise<void> {
  // NOT_IMPLEMENTED(SDK)
  throw notImplemented("SDK", definition, options)
}

/**
 * Checks a hook handler's result against the hook's output shape: drops
 * fields the hook does not take, and reports a result that is not an object
 * (the host would count it as an invalid result).
 */
export function normalizeHookOutput(
  event: string,
  output: unknown
): { output: unknown; dropped: string[] } {
  // NOT_IMPLEMENTED(SDK)
  throw notImplemented("SDK", event, output)
}
