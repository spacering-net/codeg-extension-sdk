import {
  createRuntime,
  type ExtensionRuntime,
} from "../../src/internal/runtime.js"
import {
  createMemoryPipe,
  type MemoryChannel,
} from "../../src/internal/memory-channel.js"
import { JsonRpcConnection } from "../../src/internal/rpc.js"
import type { Extension } from "../../src/extension.js"
import type {
  InitializeParams,
  InitializeResult,
  Message,
} from "../../src/generated/types.js"

/** Two connections over an in-memory pipe. */
export interface Pair {
  /** Codeg's side. */
  host: JsonRpcConnection
  /** The extension's side. */
  ext: JsonRpcConnection
  hostEnd: MemoryChannel
  extEnd: MemoryChannel
  /** Waits until every message sent so far was delivered. */
  flush(): Promise<void>
  /** Errors either side reported as unanswerable. */
  protocolErrors: unknown[]
  /** Every message the extension's side sent, in order. */
  fromExt: Message[]
  /** Every message the host's side sent, in order. */
  fromHost: Message[]
}

/** The ids of the `$/cancelRequest` notifications among `messages`. */
export function cancelledIds(messages: readonly Message[]): unknown[] {
  return messages
    .filter(
      (message) => "method" in message && message.method === "$/cancelRequest"
    )
    .map((message) => ("params" in message ? message.params : undefined))
}

export function connectedPair(): Pair {
  const [hostEnd, extEnd] = createMemoryPipe()
  const fromExt: Message[] = []
  const fromHost: Message[] = []
  const sendExt = extEnd.send.bind(extEnd)
  extEnd.send = (message: Message) => {
    fromExt.push(message)
    return sendExt(message)
  }
  const sendHost = hostEnd.send.bind(hostEnd)
  hostEnd.send = (message: Message) => {
    fromHost.push(message)
    return sendHost(message)
  }
  const protocolErrors: unknown[] = []
  const onProtocolError = (error: unknown): void => {
    protocolErrors.push(error)
  }
  const host = new JsonRpcConnection(hostEnd, { onProtocolError })
  const ext = new JsonRpcConnection(extEnd, { onProtocolError })
  return {
    host,
    ext,
    hostEnd,
    extEnd,
    flush: () => hostEnd.flushed(),
    protocolErrors,
    fromExt,
    fromHost,
  }
}

/** Lets pending promise callbacks run. */
export async function settle(turns = 200): Promise<void> {
  for (let i = 0; i < turns; i++) await Promise.resolve()
}

/** `initialize` params for tests. */
export function initParams(
  overrides: Partial<InitializeParams> = {}
): InitializeParams {
  return {
    api: { major: 1, minor: 0 },
    codegVersion: "0.53.0",
    extension: {
      id: "acme.test",
      instance: "acme.test",
      activation: "a-1",
      name: "Test",
      version: "1.0.0",
      dataDir: "/data/acme.test",
    },
    grantedCapabilities: [],
    settings: {},
    locale: "en",
    platform: "linux-x86_64",
    mode: "normal",
    ...overrides,
  }
}

/** A notification the extension sent to the host. */
export interface Sent {
  method: string
  params: unknown
}

/** A runtime on one end of a pipe, with the host on the other. */
export interface Started extends Pair {
  runtime: ExtensionRuntime
  /** Notifications the extension sent (`log`, `ui/*`), in order. */
  sent: Sent[]
  /** Requests the extension sent, in order. */
  requests: Sent[]
  /** Runs the handshake; resolves with the extension's answer. */
  handshake(params?: InitializeParams): Promise<InitializeResult>
}

const NOTIFICATIONS = ["log", "ui/panelPost", "ui/statusBar", "ui/navBadge"]

/**
 * Starts `extension` (what `defineExtension` returns) on a runtime. Host
 * requests the extension makes are answered by `answer` (default: `{}`).
 */
export function start(
  extension: Extension,
  answer: (method: string, params: unknown) => unknown = () => ({})
): Started {
  const pair = connectedPair()
  const sent: Sent[] = []
  const requests: Sent[] = []
  for (const method of NOTIFICATIONS) {
    pair.host.onNotification(method, (params) => {
      sent.push({ method, params })
    })
  }
  const hostMethods = [
    "conversations/get",
    "conversations/list",
    "conversations/sendPrompt",
    "tasks/create",
    "notify/toast",
    "storage/get",
    "storage/set",
    "settings/get",
    "secrets/get",
    "ui/openPanel",
  ]
  for (const method of hostMethods) {
    pair.host.onRequest(method, (params) => {
      requests.push({ method, params })
      return answer(method, params)
    })
  }
  const runtime = createRuntime(extension.definition, pair.ext, {
    onUnhandledError: (error) => pair.protocolErrors.push(error),
  })
  return {
    ...pair,
    runtime,
    sent,
    requests,
    async handshake(params = initParams()): Promise<InitializeResult> {
      const result = (await pair.host.request(
        "initialize",
        params
      )) as InitializeResult
      pair.host.notify("initialized", undefined)
      await pair.flush()
      return result
    },
  }
}
