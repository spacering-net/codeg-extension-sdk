// @vitest-environment jsdom

/**
 * What the user's theme paints on components (`theme.decor`): put on the page
 * and taken off by `applyTheme`, and found by its rules on the UI kit, whose
 * marks (`data-slot`, `data-variant`, the button's group) are the contract
 * with Codeg's `src/lib/theme-decor/compile.ts`.
 */

import "./helpers/dom.js"

import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { applyTheme } from "../src/frame/index.js"
import type { FrameContext } from "../src/generated/types.js"
import {
  Button,
  Card,
  Checkbox,
  Dialog,
  DialogContent,
  DialogTitle,
  Drawer,
  DrawerContent,
  DrawerTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Input,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Progress,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  Tabs,
  TabsList,
  TabsTrigger,
  Textarea,
} from "../src/ui/index.js"

const root = document.documentElement

function context(decor?: string): FrameContext {
  const theme: FrameContext["theme"] = { mode: "light", variables: {} }
  if (decor !== undefined) theme.decor = decor
  return { theme, locale: "en" }
}

const sheets = () => document.querySelectorAll("#codeg-theme-decor")

afterEach(() => {
  cleanup()
  applyTheme(context())
})

describe("applyTheme and the theme's decor", () => {
  it("puts it on the page, replaces it, and leaves nothing behind", () => {
    applyTheme(context(":root[data-theme-decor] p{color:red}"))
    expect(root.hasAttribute("data-theme-decor")).toBe(true)
    expect(sheets()).toHaveLength(1)
    const sheet = sheets()[0]

    applyTheme(context(":root[data-theme-decor] p{color:blue}"))
    expect(sheets()).toHaveLength(1)
    expect(sheets()[0]).toBe(sheet)
    expect(sheet?.textContent).toContain("blue")

    applyTheme(context())
    expect(sheets()).toHaveLength(0)
    expect(root.hasAttribute("data-theme-decor")).toBe(false)
  })
})

describe("the UI kit keeps the marks a decor looks for", () => {
  const found = (selector: string) => document.querySelector(selector)

  it("buttons, fields, cards, switches, tabs and progress", () => {
    render(
      <>
        <Button>main</Button>
        <Button variant="outline">outline</Button>
        <Button variant="secondary">secondary</Button>
        <Input />
        <Textarea />
        <Card>card</Card>
        <Switch defaultChecked />
        <Checkbox />
        <Progress value={40} />
        <Tabs defaultValue="a">
          <TabsList>
            <TabsTrigger value="a">a</TabsTrigger>
          </TabsList>
        </Tabs>
      </>
    )
    for (const selector of [
      '.group\\/button[data-variant="default"]',
      '.group\\/button[data-variant="outline"]',
      '.group\\/button[data-variant="secondary"]',
      '[data-slot="input"]',
      '[data-slot="textarea"]',
      '[data-slot="card"]',
      '[data-slot="switch"][data-state="checked"]',
      '[data-slot="checkbox"]',
      '[data-slot="progress-indicator"]',
      '[data-slot="tabs-list"]:not([data-variant="line"]) > [data-slot="tabs-trigger"][data-state="active"]',
    ]) {
      expect(found(selector), selector).not.toBeNull()
    }
  })

  it("what opens", () => {
    render(
      <>
        <Select open value="a">
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="a">chosen</SelectItem>
          </SelectContent>
        </Select>
        <Popover open>
          <PopoverTrigger />
          <PopoverContent>popover</PopoverContent>
        </Popover>
        <DropdownMenu open>
          <DropdownMenuTrigger />
          <DropdownMenuContent>
            <DropdownMenuItem>item</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </>
    )
    for (const selector of [
      '[data-slot="select-trigger"]',
      '[data-slot="select-content"] [data-slot="select-item"]',
      '[data-slot="popover-content"]',
      '[data-slot="dropdown-menu-content"] [data-slot^="dropdown-menu-"][role^="menuitem"]',
    ]) {
      expect(found(selector), selector).not.toBeNull()
    }
  })

  it("dialogs and drawers", () => {
    render(
      <Dialog open>
        <DialogContent>
          <DialogTitle>dialog</DialogTitle>
        </DialogContent>
      </Dialog>
    )
    expect(
      screen.getByText("dialog").closest('[data-slot="dialog-content"]')
    ).not.toBeNull()
    cleanup()
    render(
      <Drawer open>
        <DrawerContent>
          <DrawerTitle>drawer</DrawerTitle>
        </DrawerContent>
      </Drawer>
    )
    expect(
      screen.getByText("drawer").closest('[data-slot="drawer-popup"]')
    ).not.toBeNull()
  })
})
