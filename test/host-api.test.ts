import { describe, it } from "vitest"

describe("host api client", () => {
  it.todo("has one namespaced method per HOST_METHODS entry")
  it.todo("sends a request with the method's name and params")
  it.todo("sends notifications without an id")
  it.todo("rejects with a CodegError carrying the host's code and data")
  it.todo("has() is true for a method Codeg's API minor version offers")
  it.todo("has() is false for a method newer than Codeg's API minor version")
  it.todo("statusBar.set sends ui/statusBar with the item id")
  it.todo("nav.setBadge sends ui/navBadge")
  it.todo("panels.post sends ui/panelPost")
  it.todo("log levels send the log notification")
  it.todo("settings.onDidChange is called on settings/changed")
})

describe("events", () => {
  it.todo("delivers event/deliver to every handler of the event")
  it.todo("keeps delivering after a handler throws")
})
