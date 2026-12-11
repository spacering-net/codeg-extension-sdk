/**
 * `@spacering-net/codeg-extension`: the process side of a Codeg extension.
 *
 * The entry module default-exports `defineExtension({ activate, deactivate })`;
 * `activate` receives the {@link Codeg} object with the host API by namespace
 * and the registration helpers. Underneath is a thin JSON-RPC 2.0 client over
 * the process's stdin and stdout.
 */

export {
  defineExtension,
  initializeParams,
  EXTENSION_DATA_DIR_ENV,
  EXTENSION_ID_ENV,
} from "./extension.js"
export type {
  Codeg,
  CommandContext,
  CommandHandler,
  CommandsNamespace,
  ContribContext,
  ContribHandler,
  ContribKind,
  ContribKinds,
  ContribNamespace,
  EventHandler,
  EventsNamespace,
  Extension,
  ExtensionDefinition,
  ExtensionInfo,
  HookContext,
  HookHandler,
  HooksNamespace,
  LineTransport,
  Logger,
  MigrateCodeg,
  MigrateContext,
  NavNamespace,
  NotifyNamespace,
  PanelRequestContext,
  PanelRequestHandler,
  PanelRequestHandlers,
  PanelsNamespace,
  RequestContext,
  RunOptions,
  SettingsMigrator,
  SettingsNamespace,
  StatusBarNamespace,
  ToolCallContext,
  ToolHandler,
  ToolsNamespace,
} from "./extension.js"
export {
  CodegError,
  ERROR_CODE_NAMES,
  ErrorCode,
  isCodegError,
  NOT_IMPLEMENTED_DATA_KEY,
} from "./errors.js"
export type { CallOptions } from "./call-options.js"
export type { Disposable } from "./disposable.js"

// The method table and the protocol's constants, generated from Codeg's
// schemas.
export {
  API_VERSION,
  ERROR_CODES,
  EVENTS,
  FRAME,
  FRAME_HOST_METHODS,
  FRAME_MOUNT_METHODS,
  FRAME_WINDOW_METHODS,
  HOOKS,
  HOST_METHODS,
  PROTOCOL,
  PROTOCOL_METHODS,
} from "./generated/meta.js"
export type {
  CallSurface,
  EventMap,
  FrameDirection,
  FrameHostMethodName,
  FrameMethods,
  FrameMountMethodName,
  FrameMountMethods,
  FrameWindowMethodName,
  FrameWindowMethods,
  HookMap,
  HostMethodName,
  HostMethods,
  HostMethodSpec,
  HostNotificationName,
  HostRequestName,
  MethodKind,
  ProtocolDirection,
  ProtocolMethods,
  ProtocolMethodSpec,
} from "./generated/meta.js"
// Every namespace interface of the host API (`ConversationsApi`, …).
export type * from "./generated/host-api.js"
// Every wire type (manifest, host API, protocol, hooks, events, iframe
// bridge), named as in Codeg's Rust source.
export type * from "./generated/types.js"
