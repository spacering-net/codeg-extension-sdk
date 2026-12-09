// @vitest-environment jsdom

import "./helpers/dom.js"

import type { ReactElement } from "react"
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogTitle,
  Avatar,
  AvatarFallback,
  Badge,
  Button,
  ButtonGroup,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Checkbox,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  Command,
  CommandInput,
  CommandItem,
  CommandList,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Drawer,
  DrawerContent,
  DrawerTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Empty,
  EmptyTitle,
  Field,
  FieldLabel,
  Input,
  InputGroup,
  InputGroupInput,
  Item,
  ItemContent,
  Label,
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationLink,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Progress,
  RadioGroup,
  RadioGroupItem,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Separator,
  Skeleton,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
  cn,
} from "../src/ui/index.js"
import { Markdown } from "../src/ui/markdown.js"

afterEach(() => {
  cleanup()
})

/** The one element with this `data-slot` in the document. */
function slot(name: string): HTMLElement {
  const found = document.querySelectorAll<HTMLElement>(`[data-slot="${name}"]`)
  expect(found.length, `[data-slot="${name}"]`).toBe(1)
  return found[0]
}

function classes(element: Element): string[] {
  return element.getAttribute("class")?.split(/\s+/) ?? []
}

describe("cn", () => {
  it("joins classes and lets the later Tailwind class win", () => {
    expect(cn("px-2", false, "px-4", ["text-sm"])).toBe("px-4 text-sm")
  })
})

describe("components render with Codeg's slots and classes", () => {
  const cases: {
    name: string
    ui: ReactElement
    slot: string
    has?: string[]
    attrs?: Record<string, string>
  }[] = [
    {
      name: "Button",
      ui: (
        <Button variant="destructive" size="sm">
          Go
        </Button>
      ),
      slot: "button",
      has: ["rounded-4xl", "bg-destructive/10", "h-8"],
      attrs: { "data-variant": "destructive", "data-size": "sm" },
    },
    {
      name: "Button (default)",
      ui: <Button>Go</Button>,
      slot: "button",
      has: ["bg-primary", "h-9"],
    },
    {
      name: "Badge",
      ui: <Badge variant="secondary">New</Badge>,
      slot: "badge",
      has: ["bg-secondary", "rounded-4xl"],
      attrs: { "data-variant": "secondary" },
    },
    { name: "Input", ui: <Input />, slot: "input" },
    { name: "Textarea", ui: <Textarea />, slot: "textarea" },
    { name: "Label", ui: <Label>Name</Label>, slot: "label" },
    {
      name: "Field",
      ui: (
        <Field>
          <FieldLabel>Name</FieldLabel>
        </Field>
      ),
      slot: "field",
    },
    {
      name: "InputGroup",
      ui: (
        <InputGroup>
          <InputGroupInput />
        </InputGroup>
      ),
      slot: "input-group",
      has: ["rounded-4xl"],
    },
    { name: "Separator", ui: <Separator />, slot: "separator" },
    {
      name: "Skeleton",
      ui: <Skeleton />,
      slot: "skeleton",
      has: ["animate-pulse"],
    },
    { name: "Checkbox", ui: <Checkbox />, slot: "checkbox" },
    { name: "Switch", ui: <Switch />, slot: "switch" },
    {
      name: "RadioGroup",
      ui: (
        <RadioGroup defaultValue="a">
          <RadioGroupItem value="a" />
        </RadioGroup>
      ),
      slot: "radio-group-item",
      attrs: { "data-state": "checked" },
    },
    {
      name: "Tabs",
      ui: (
        <Tabs defaultValue="a">
          <TabsList variant="line">
            <TabsTrigger value="a">A</TabsTrigger>
          </TabsList>
          <TabsContent value="a">a</TabsContent>
        </Tabs>
      ),
      slot: "tabs-list",
      has: ["bg-transparent"],
      attrs: { "data-variant": "line" },
    },
    {
      name: "Avatar",
      ui: (
        <Avatar>
          <AvatarFallback>AB</AvatarFallback>
        </Avatar>
      ),
      slot: "avatar-fallback",
    },
    {
      name: "Progress",
      ui: <Progress value={40} />,
      slot: "progress-indicator",
    },
    {
      name: "Empty",
      ui: (
        <Empty>
          <EmptyTitle>Nothing</EmptyTitle>
        </Empty>
      ),
      slot: "empty-title",
    },
    {
      name: "Item",
      ui: (
        <Item variant="outline">
          <ItemContent>Row</ItemContent>
        </Item>
      ),
      slot: "item",
      has: ["border-border"],
      attrs: { "data-variant": "outline" },
    },
    {
      name: "ButtonGroup",
      ui: (
        <ButtonGroup>
          <Button>A</Button>
        </ButtonGroup>
      ),
      slot: "button-group",
    },
    {
      name: "Pagination",
      ui: (
        <Pagination>
          <PaginationContent>
            <PaginationItem>
              <PaginationLink isActive>1</PaginationLink>
            </PaginationItem>
          </PaginationContent>
        </Pagination>
      ),
      slot: "pagination-link",
      attrs: { "aria-current": "page" },
    },
    {
      name: "Collapsible",
      ui: (
        <Collapsible defaultOpen>
          <CollapsibleTrigger>Toggle</CollapsibleTrigger>
          <CollapsibleContent>Body</CollapsibleContent>
        </Collapsible>
      ),
      slot: "collapsible-content",
    },
    {
      name: "Card",
      ui: (
        <Card size="sm">
          <CardHeader>
            <CardTitle>Title</CardTitle>
          </CardHeader>
          <CardContent>Body</CardContent>
        </Card>
      ),
      slot: "card",
      has: ["rounded-2xl", "bg-card"],
      attrs: { "data-size": "sm" },
    },
    {
      name: "Command",
      ui: (
        <Command>
          <CommandInput placeholder="Search" />
          <CommandList>
            <CommandItem>One</CommandItem>
          </CommandList>
        </Command>
      ),
      slot: "command-item",
    },
    {
      name: "Table",
      ui: (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Key</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow>
              <TableCell>WEB-1</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      ),
      slot: "table-container",
      has: ["rounded-md", "border"],
    },
  ]

  for (const c of cases) {
    it(c.name, () => {
      render(c.ui)
      const element = slot(c.slot)
      for (const name of c.has ?? []) expect(classes(element)).toContain(name)
      for (const [name, value] of Object.entries(c.attrs ?? {}))
        expect(element.getAttribute(name)).toBe(value)
    })
  }

  it("Tooltip (open)", () => {
    render(
      <TooltipProvider>
        <Tooltip open>
          <TooltipTrigger>?</TooltipTrigger>
          <TooltipContent>Help</TooltipContent>
        </Tooltip>
      </TooltipProvider>
    )
    expect(document.body.contains(slot("tooltip-content"))).toBe(true)
  })

  it("DropdownMenu (open)", () => {
    render(
      <DropdownMenu open>
        <DropdownMenuTrigger>Menu</DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem variant="destructive">Delete</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    )
    expect(slot("dropdown-menu-item").getAttribute("data-variant")).toBe(
      "destructive"
    )
  })

  it("AlertDialog (open)", () => {
    render(
      <AlertDialog open>
        <AlertDialogContent>
          <AlertDialogTitle>Sure?</AlertDialogTitle>
          <AlertDialogAction>Yes</AlertDialogAction>
        </AlertDialogContent>
      </AlertDialog>
    )
    expect(classes(slot("alert-dialog-content"))).toContain("rounded-4xl")
  })

  it("Drawer (open)", () => {
    render(
      <Drawer open swipeDirection="right">
        <DrawerContent>
          <DrawerTitle>Issue</DrawerTitle>
        </DrawerContent>
      </Drawer>
    )
    expect(slot("drawer-popup").getAttribute("data-swipe-axis")).toBe("x")
    expect(screen.getByText("Issue")).toBeTruthy()
  })
})

describe("layers portal to the body and close on Escape", () => {
  /** Presses Escape where the focus is (or on the body). */
  function escape(): void {
    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: "Escape",
      code: "Escape",
    })
  }

  it("Dialog", async () => {
    const { container } = render(
      <Dialog defaultOpen>
        <DialogContent>
          <DialogTitle>Title</DialogTitle>
          <DialogDescription>Text</DialogDescription>
        </DialogContent>
      </Dialog>
    )
    const content = slot("dialog-content")
    expect(container.contains(content)).toBe(false)
    expect(document.body.contains(content)).toBe(true)
    escape()
    await waitFor(() =>
      expect(document.querySelector('[data-slot="dialog-content"]')).toBeNull()
    )
  })

  it("Popover", async () => {
    const onOpenChange = vi.fn()
    const { container } = render(
      <Popover defaultOpen onOpenChange={onOpenChange}>
        <PopoverTrigger>Open</PopoverTrigger>
        <PopoverContent>Body</PopoverContent>
      </Popover>
    )
    const content = slot("popover-content")
    expect(container.contains(content)).toBe(false)
    expect(document.body.contains(content)).toBe(true)
    escape()
    await waitFor(() =>
      expect(document.querySelector('[data-slot="popover-content"]')).toBeNull()
    )
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it("Select", async () => {
    const { container } = render(
      <Select defaultOpen defaultValue="a">
        <SelectTrigger>
          <SelectValue />
        </SelectTrigger>
        <SelectContent position="popper">
          <SelectItem value="a">Alpha</SelectItem>
          <SelectItem value="b">Beta</SelectItem>
        </SelectContent>
      </Select>
    )
    const content = slot("select-content")
    expect(container.contains(content)).toBe(false)
    expect(document.body.contains(content)).toBe(true)
    escape()
    await waitFor(() =>
      expect(document.querySelector('[data-slot="select-content"]')).toBeNull()
    )
  })
})

describe("Markdown", () => {
  it("renders GitHub-flavored Markdown with Codeg's classes", () => {
    render(
      <Markdown>
        {
          "# Title\n\nSome `code` and **bold**.\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n- [x] done\n"
        }
      </Markdown>
    )
    const root = slot("markdown")
    expect(classes(root)).toContain("space-y-4")
    expect(classes(root.querySelector("h1")!)).toContain("text-3xl")
    expect(classes(root.querySelector("code")!)).toContain("bg-muted")
    expect(classes(root.querySelector("strong")!)).toContain("font-semibold")
    expect(
      root.querySelector('[data-slot="markdown-table"] table')
    ).not.toBeNull()
    expect(root.querySelector('input[type="checkbox"]')).not.toBeNull()
  })

  it("draws only data: images and links the others", () => {
    const data =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="
    render(
      <Markdown>
        {`![inline](${data})\n\n![remote](https://example.com/x.png)`}
      </Markdown>
    )
    const images = document.querySelectorAll("img")
    expect(images.length).toBe(1)
    expect(images[0].getAttribute("src")).toBe(data)
    const link = screen.getByText("remote")
    expect(link.tagName).toBe("A")
    expect(link.getAttribute("href")).toBe("https://example.com/x.png")
  })

  it("lets a link around a remote image own the click", () => {
    const onOpenLink = vi.fn()
    const { container } = render(
      <Markdown onOpenLink={onOpenLink}>
        {"[![build](https://ci.example/badge.svg)](https://ci.example/build/1)"}
      </Markdown>
    )
    expect(container.querySelectorAll("a")).toHaveLength(1)
    fireEvent.click(screen.getByText("build"))
    expect(onOpenLink).toHaveBeenCalledTimes(1)
    expect(onOpenLink).toHaveBeenCalledWith("https://ci.example/build/1")
  })

  it("opens links through onOpenLink", () => {
    const onOpenLink = vi.fn()
    render(
      <Markdown onOpenLink={onOpenLink}>
        {"[Codeg](https://codeg.ai) and [bad](javascript:alert(1))"}
      </Markdown>
    )
    fireEvent.click(screen.getByText("Codeg"))
    expect(onOpenLink).toHaveBeenCalledWith("https://codeg.ai")
    // react-markdown drops the unsafe URL: nothing to open.
    fireEvent.click(screen.getByText("bad"))
    expect(onOpenLink).toHaveBeenCalledTimes(1)
  })
})
