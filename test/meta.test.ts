import { describe, expect, it } from "vitest"

import {
  EVENTS,
  FRAME_HOST_METHODS,
  FRAME_MOUNT_METHODS,
  FRAME_WINDOW_METHODS,
  HOOKS,
  HOST_METHODS,
} from "../src/index.js"

describe("generated method table", () => {
  it("has unique method names", () => {
    const names = HOST_METHODS.map((m) => m.name)
    expect(new Set(names).size).toBe(names.length)
  })

  it("lists as frame-callable exactly the methods with the frame surface", () => {
    const framed = HOST_METHODS.filter((m) =>
      (m.surfaces as readonly string[]).includes("frame")
    ).map((m) => m.name)
    expect([...FRAME_HOST_METHODS]).toEqual(framed)
  })

  it("lists the window methods apart from the host methods", () => {
    expect([...FRAME_WINDOW_METHODS]).toEqual([
      "ui/openUrl",
      "ui/open",
      "ui/launchPanel",
      "ui/setPageAction",
    ])
    const hostNames = new Set<string>(HOST_METHODS.map((m) => m.name))
    for (const name of FRAME_WINDOW_METHODS) {
      expect(hostNames.has(name), name).toBe(false)
    }
  })

  it("lists the mount calls apart from the host and window methods", () => {
    expect([...FRAME_MOUNT_METHODS]).toEqual([
      "fileViewer/read",
      "fileViewer/write",
      "timelineItem/read",
    ])
    const known = new Set<string>([
      ...HOST_METHODS.map((m) => m.name),
      ...FRAME_WINDOW_METHODS,
    ])
    for (const name of FRAME_MOUNT_METHODS) {
      expect(known.has(name), name).toBe(false)
    }
  })

  it("allows only log and settings/get during a settings migration", () => {
    const allowed = HOST_METHODS.filter((m) => m.allowedInMigration).map(
      (m) => m.name
    )
    expect(allowed.sort()).toEqual(["log", "settings/get"])
  })

  it("names a hooks:* capability for every hook and events:* for every event", () => {
    for (const hook of HOOKS) expect(hook.capability).toMatch(/^hooks:/)
    for (const event of EVENTS) expect(event.capability).toMatch(/^events:/)
  })
})
