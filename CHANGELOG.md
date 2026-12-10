# Changelog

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
