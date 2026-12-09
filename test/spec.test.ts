import { describe, expect, it } from "vitest"

import {
  bindState,
  createSpec,
  element,
  HostAction,
  hostAction,
  item,
  panelPost,
  request,
  spec,
  state,
  statePatch,
  type UIElement,
} from "../src/spec/index.js"

describe("spec helpers", () => {
  it("state, bindState and item build the json-render references", () => {
    expect(state("/issues")).toEqual({ $state: "/issues" })
    expect(bindState("/filter")).toEqual({ $bindState: "/filter" })
    expect(item("title")).toEqual({ $item: "title" })
    expect(item()).toEqual({ $item: "" })
    expect(element("Badge", { text: state("/status") })).toEqual({
      type: "Badge",
      props: { text: { $state: "/status" } },
    })
    expect(element("Stack", {}, ["a", "b"])).toEqual({
      type: "Stack",
      props: {},
      children: ["a", "b"],
    })
  })

  it("request builds a codeg.request action binding", () => {
    expect(request("refresh")).toEqual({
      action: "codeg.request",
      params: { name: "refresh" },
    })
    expect(
      request(
        "moveIssue",
        { key: item("key") },
        {
          confirm: { title: "Move?", message: "Move the issue to Done" },
        }
      )
    ).toEqual({
      action: "codeg.request",
      params: { name: "moveIssue", input: { key: { $item: "key" } } },
      confirm: { title: "Move?", message: "Move the issue to Done" },
    })
  })

  it("hostAction builds a binding for each Codeg action", () => {
    expect(Object.values(HostAction).sort()).toEqual([
      "codeg.copy",
      "codeg.draftMessage",
      "codeg.launchPanel",
      "codeg.openConversation",
      "codeg.openFolder",
      "codeg.openTask",
      "codeg.openUrl",
      "codeg.request",
    ])
    expect(
      hostAction(HostAction.openConversation, {
        conversationId: item("conversationId"),
      })
    ).toEqual({
      action: "codeg.openConversation",
      params: { conversationId: { $item: "conversationId" } },
    })
    expect(hostAction("codeg.openFolder", { folderId: "3" })).toEqual({
      action: "codeg.openFolder",
      params: { folderId: "3" },
    })
    expect(hostAction("codeg.openTask", { taskId: state("/task") })).toEqual({
      action: "codeg.openTask",
      params: { taskId: { $state: "/task" } },
    })
    expect(
      hostAction("codeg.draftMessage", {
        text: "Fix PROJ-123",
        conversationId: undefined,
      })
    ).toEqual({
      action: "codeg.draftMessage",
      params: { text: "Fix PROJ-123" },
    })
    expect(hostAction("codeg.openUrl", { url: "https://acme.dev" })).toEqual({
      action: "codeg.openUrl",
      params: { url: "https://acme.dev" },
    })
    expect(
      hostAction("codeg.launchPanel", {
        panel: "page",
        placement: "page",
        launch: { key: "WEB-142", action: "start" },
      })
    ).toEqual({
      action: "codeg.launchPanel",
      params: {
        panel: "page",
        placement: "page",
        launch: { key: "WEB-142", action: "start" },
      },
    })
    expect(
      hostAction("codeg.copy", { text: item("key") }, { preventDefault: true })
    ).toEqual({
      action: "codeg.copy",
      params: { text: { $item: "key" } },
      preventDefault: true,
    })
    expect(
      hostAction("codeg.request", {
        name: "load",
        input: { page: 2 },
        resultPath: "/issues",
      })
    ).toEqual({
      action: "codeg.request",
      params: { name: "load", input: { page: 2 }, resultPath: "/issues" },
    })
  })

  it("spec refuses a missing root or child key", () => {
    const card = element("Card", { title: "x" }, ["body"])
    expect(() => spec("card", { card })).toThrow(/"body"/)
    expect(() => spec("main", { card: element("Card", {}) })).toThrow(/root/)
    const slotted: UIElement = {
      type: "Dialog",
      props: {},
      slots: { footer: ["missing"] },
    }
    expect(() => spec("dialog", { dialog: slotted })).toThrow(/"missing"/)
    // Inherited keys are not elements.
    expect(() => spec("toString", { card: element("Card", {}) })).toThrow(
      /root/
    )
    expect(
      spec("card", { card, body: element("Text", { text: "hi" }) }, { a: 1 })
    ).toEqual({
      root: "card",
      elements: { card, body: { type: "Text", props: { text: "hi" } } },
      state: { a: 1 },
    })
  })

  it("spec refuses a children cycle", () => {
    expect(() =>
      spec("a", {
        a: element("Stack", {}, ["b"]),
        b: element("Stack", {}, ["c"]),
        c: element("Stack", {}, ["a"]),
      })
    ).toThrow(/cycle: a → b → c → a/)
    expect(() => spec("a", { a: element("Stack", {}, ["a"]) })).toThrow(/cycle/)
    // A cycle among elements the root does not reach is refused too.
    expect(() =>
      spec("root", {
        root: element("Text", {}),
        x: { type: "Stack", props: {}, slots: { s: ["y"] } },
        y: element("Stack", {}, ["x"]),
      })
    ).toThrow(/cycle/)
    // Sharing a child is not a cycle.
    expect(() =>
      spec("a", {
        a: element("Stack", {}, ["b", "c"]),
        b: element("Stack", {}, ["c"]),
        c: element("Text", {}),
      })
    ).not.toThrow()
  })

  it("statePatch refuses pointers through __proto__, constructor or prototype", () => {
    expect(statePatch({ "/issues/0/title": "x", "": { a: 1 } })).toEqual({
      "/issues/0/title": "x",
      "": { a: 1 },
    })
    expect(() => statePatch({ "/__proto__/polluted": true })).toThrow(
      /__proto__/
    )
    expect(() => statePatch({ "/a/constructor/prototype": 1 })).toThrow(
      /constructor/
    )
    expect(() => statePatch({ "/prototype": 1 })).toThrow(/prototype/)
    // Escaped segments are checked after unescaping.
    expect(() => statePatch({ "/x/__proto__~1y": 1 })).not.toThrow()
    expect(() => statePatch({ "/x~0/__proto__": 1 })).toThrow(/__proto__/)
    // A value carrying its own __proto__ key is refused as well.
    const poisoned = JSON.parse('{"__proto__": {"polluted": true}}') as unknown
    expect(() => statePatch({ "/a": { nested: poisoned } })).toThrow(
      /__proto__/
    )
    expect(() => statePatch({ "": [1] })).toThrow(/object/)
    expect(() => statePatch({ issues: 1 })).toThrow(/JSON Pointer/)
    expect(() => panelPost("board", { state: { "/constructor": 1 } })).toThrow(
      /constructor/
    )
  })

  it("createSpec builds the same spec as spec()", () => {
    const elements = {
      card: element("Card", { title: "Board" }, ["list"]),
      list: element("Stack", {}, ["row"]),
      row: element("Text", { text: item("title") }),
    }
    const built = createSpec()
      .add("card", elements.card)
      .add("list", element("Text", {}))
      .add("list", elements.list)
      .add("row", elements.row)
      .state({ issues: [] })
      .build("card")
    expect(built).toEqual(spec("card", elements, { issues: [] }))
    expect(() =>
      createSpec().add("a", element("Text", {})).build("b")
    ).toThrow()
    expect(panelPost("board", { spec: built })).toEqual({
      panel: "board",
      spec: built,
    })
  })
})
