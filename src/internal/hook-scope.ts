import { AsyncLocalStorage } from "node:async_hooks"

/**
 * Tracks whether code runs on behalf of a hook handler (plan §6.3): the hook
 * handler and every async continuation it starts see the scope, and the
 * scope ends when the hook's answer is sent. Work the handler left running
 * (a timer, an un-awaited promise) is no longer "in the hook" after that.
 *
 * Process side only: imports `node:async_hooks`, so the frame entry must
 * never import this file.
 */

interface HookScope {
  active: boolean
}

const storage = new AsyncLocalStorage<HookScope>()

/** Runs `fn` inside a new hook scope; the scope ends when the result settles. */
export async function runInHookScope<T>(fn: () => T | Promise<T>): Promise<T> {
  const scope: HookScope = { active: true }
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
