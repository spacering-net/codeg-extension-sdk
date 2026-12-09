# Changelog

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
