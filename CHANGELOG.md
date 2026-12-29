# Changelog

## 1.7.0

For Codeg's host API 1.7 (Codeg 0.61.0).

- Extension themes that dress components reach iframe panels:
  `FrameTheme.decor` is a style sheet with the theme's looks for the current
  mode. `connect()` (`applyTheme`) puts it on the page and takes it off with
  the theme, so the UI kit's buttons, inputs, selects, menus, dialogs, cards,
  switches, tabs, tooltips and scrollbars look as they do in Codeg. Nothing to
  change in a panel that uses the kit; rebuild it with this version.
- `data-decor-part` gives something the panel draws itself the same look:
  `button`, `field`, `menu`, `menuItem`, `card` or `notice`.
- A theme of an extension takes a `decor`
  (`ThemeContribution`, `ThemeDecor`), and `schema/theme-drawing.schema.json`
  is the schema of its drawings. Codeg 0.60.0 and older refuse a manifest
  with it.
- The event of a finished turn has `failure`: what the turn failed on, when
  the agent said so. A turn that failed may end `end_turn` all the same.
- `API_VERSION` is 1.7. Schema synced from codeg 4ac6c7647.

## 1.6.0

For Codeg's host API 1.6 (Codeg 0.59.0).

- Pages kept open in the background: a manifest takes `keepPagesAlive`
  (`Manifest.keepPagesAlive`). With `true`, the extension's pages stay
  mounted, hidden, while the user is on another page. It is a default the
  user can change in the extension's settings, and needs a panel with the
  `page` placement. Codeg before 0.59.0 refuses a manifest with it: set
  `"codeg": ">=0.59.0"`.
- Without it, Codeg 0.59.0 unmounts a page as soon as the user leaves it;
  earlier versions kept the last five.
- `API_VERSION` is 1.6. Schema synced from codeg abaf2bbed.

## 1.5.0

For Codeg's host API 1.5 (Codeg 0.57.0).

- Status bar popovers: a manifest's `contributes.statusBar[]` entry takes
  `popover`, the id of one of the extension's panels
  (`StatusBarContribution.popover`). A click opens that panel in a popover
  above the item instead of running its `command`. Codeg before 0.57.0
  refuses a manifest with a `popover`: set `"codeg": ">=0.57.0"`.
- `statusBar.set` takes `compactText` (`StatusBarItemUpdate.compactText`, at
  most 24 characters): the text a narrow status bar shows instead of the icon
  alone. Older Codeg ignores it.
- `API_VERSION` is 1.5. Schema synced from codeg b56913a50.

## 1.4.2

- Frames: `FrameClient.call` takes the mount calls directly, typed
  (`FrameCallMethods` now includes `FrameMountMethods`):
  `codeg.call("fileViewer/read", {})` and so on. `callMount` from 1.4.1 is
  gone; call `codeg.call` instead.

## 1.4.1

- Frames: `callMount(client, method, params)` makes a mount point's calls,
  typed: `fileViewer/read` (→ `FileViewerDocument`), `fileViewer/write`
  (`FileViewerWriteParams` → `FileViewerWriteResult`) and
  `timelineItem/read` (→ `TimelineItem`), no cast needed. Codeg lists them
  in `frame/ready`'s `methods` only in a mount point's frame (elsewhere
  they fail with `capability_denied`) and answers only its own kind's. New
  exports `FrameMountMethods`, `FrameMountMethodName` and
  `FRAME_MOUNT_METHODS`, generated from the schema's `x-codeg-mount-calls`.
  `FrameClient`, `FrameCallName` and `FrameCallMethods` are unchanged.
  No change for Codeg: the schema is still the one of codeg ac31aba97.

## 1.4.0

For Codeg's host API 1.4.

- The hook rule applies per call: host requests a hook handler makes, and
  whatever it starts until it returns (across awaits and timers), carry the
  `hook/run`'s id in the request's `hookRun` member; the `initialize` result
  says so with `hookScopedCalls: true`. Codeg then refuses a mutating call
  with `invalid_state` only when it comes from a hook handler still running;
  an event handler, a command or a panel request running at the same time
  calls as usual. With SDK 1.3 and older, Codeg refused those methods to the
  whole process while any hook ran.
- The test host follows the same rule: `RecordedCall.inHook` is set for the
  hook handler's own calls only.
- `git/status`: `GitStatusResult.truncated`. The result lists at most 10,000
  entries; `truncated` is `true` when the work tree has more.
- README: the storage limits (5 MB of keys and values, 10,000 keys,
  `rate_limited`) and the notification rate limit (a burst of 5, then 1 per
  second).
- Schema synced from codeg ac31aba97.

## 1.3.1

- README only: npm and CI badges, an install section with the SDK, host API
  and Codeg versions, links to Codeg's GitHub repository; the stale "Not
  published yet" note is gone. No code changes.

## 1.3.0

For Codeg's host API 1.3.

- Page header actions: `PanelContribution.actions` (`PanelAction`: `id`,
  `title`, `icon`, `command?`; at most 3, on a panel with the `page`
  placement), drawn by Codeg in the window's top-right corner while the panel
  is shown as a page.
- `FrameClient.onAction(listener)`: called with the action's `id` when the
  user clicks an action without a `command` (`frame/action`,
  `FrameActionParams`).
- Frame window method `ui/setPageAction {id, badge?, disabled?, busy?}`
  (`SetPageActionParams`): the page's frame sets an action's badge (`0` or
  `null` removes it), disabled and busy state; omitted fields keep theirs.
- Declarative panels: Codeg keeps a read-only `/codeg/context`
  (`{ folderId, conversationId }`) in the panel's state, replaced once per
  switch of the window's folder or conversation, for a `watch` to load on.
  In chat mode the folder is `null` there, in requests' `PanelContext` and
  in iframes' `FrameContext.workspace` (absent).
- Schema synced from codeg de2819095.

## 1.2.0

For Codeg's host API 1.2.

- UI kit: `@spacering-net/codeg-extension/ui` (Codeg's own components and
  `cn`), `ui/markdown` (`Markdown`), and the CSS: `ui/styles.css`
  (compiled), `ui/theme.css` (for a panel that runs Tailwind CSS v4 itself).
  React 19 is an optional peer dependency.
- Frame window methods: `FrameClient.call` and `has` take `ui/openUrl`,
  `ui/open` and `ui/launchPanel`, gated by `frame/ready`'s `methods` like
  the host methods; `FRAME_WINDOW_METHODS` and `FrameWindowMethods` list
  them, `FRAME.maxLaunchBytes` is the limit of a `launch` value.
- `FrameContext.launch` (`{id, data}`): what the panel was launched with.
  Declarative panels get the `codeg.launchPanel` action (`HostAction.launchPanel`).
- `applyTheme` follows Codeg's zoom (`FrameTheme.zoom`: the root font size is
  `16px × zoom / 100`), sets `data-ws-surface` on the root while Codeg's
  workspace background is on, and registers the interface font Codeg sends
  (`FrameTheme.font`, when it is one Codeg bundles) with `FontFace`.
- Task fields: `Task.source`, `createdBy`, `pullRequest`, `completion`,
  `mergeCommit`, `deliverable`; `CreateTaskParams.source`, `branchHint`,
  `deliverable`; `TaskChangedEvent.source`, `createdBy`.
