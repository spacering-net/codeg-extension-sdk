import { AsyncLocalStorage } from "node:async_hooks"

import type { RequestId } from "../generated/types.js"

/**
 * Tracks whether code runs on behalf of a hook handler (plan §6.3): the hook
 * handler and every async continuation it starts see the scope, and the
 * scope ends when the hook's answer is sent. Work the handler left running
 * (a timer, an un-awaited promise) is no longer "in the hook" after that.
 * Code that runs meanwhile but was not started by the handler (an event
 * handler, a command) never sees it.
 *
 * The scope names its `hook/run` request: host requests made in it carry
 * that id (`hookRun`), so Codeg applies the hook rule to them and to nothing
 * else the process does meanwhile (API 1.4).
 *
 * Process side only: imports `node:async_hooks`, so the frame entry must
 * never import this file.
 */

interface HookScope {
  /** The `id` of the `hook/run` request the handler answers. */
  readonly hookRun: RequestId
  active: boolean
}

const storage = new AsyncLocalStorage<HookScope>()

/**
 * Runs `fn` inside a new hook scope for the `hook/run` request `hookRun`;
 * the scope ends when the result settles.
 */
export async function runInHookScope<T>(
  hookRun: RequestId,
  fn: () => T | Promise<T>
): Promise<T> {
  const scope: HookScope = { hookRun, active: true }
  try {
    return await storage.run(scope, fn)
  } finally {
    scope.active = false
  }
}

/** Whether the caller runs on behalf of a hook handler that has not answered yet. */
export function inHookScope(): boolean {
  return storage.getStore()?.active === true
}

/**
 * The `id` of the `hook/run` whose unanswered handler the caller runs on
 * behalf of, if any: the tag of a host request made now.
 */
export function currentHookRun(): RequestId | undefined {
  const scope = storage.getStore()
  return scope?.active === true ? scope.hookRun : undefined
}
