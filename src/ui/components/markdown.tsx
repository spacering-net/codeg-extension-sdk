// The kit's own (not synced from Codeg): Markdown with the element classes
// of Codeg's message area (Streamdown's, with Codeg's adjustments), rendered
// with react-markdown and remark-gfm. No syntax highlighting, math or
// diagrams.

import * as React from "react"
import ReactMarkdown, {
  defaultUrlTransform,
  type Components,
  type UrlTransform,
} from "react-markdown"
import remarkGfm from "remark-gfm"

import { cn } from "../lib/utils.js"

/** Props of {@link Markdown}. */
interface MarkdownProps {
  /** The Markdown (GitHub-flavored: tables, task lists, strikethrough, autolinks). */
  children: string
  /** Classes for the wrapping `<div>`. */
  className?: string
  /**
   * Opens a link the reader clicks. Without it a link is a plain
   * `target="_blank"` link, which a sandboxed iframe panel may not open; in
   * a Codeg panel, open it through Codeg:
   * `(url) => void codeg.call("ui/openUrl", { url })`.
   */
  onOpenLink?: (href: string) => void
}

const REMARK_PLUGINS = [remarkGfm]

const LINK_CLASS = "wrap-anywhere font-medium text-primary underline"

/** Set inside a link: an image there is shown as its text, so the link
 *  (and not a nested one to the image) owns the click. */
const InsideLink = React.createContext(false)

/** An image's own bytes (`data:image/…`): the only image source drawn. */
function isDataImage(src: string): boolean {
  return /^data:image\//i.test(src)
}

/**
 * react-markdown's URL filter, except that an image may also have a
 * `data:image/…` source. Any other image is shown as a link to it: the panel
 * loads nothing from the network by itself.
 */
const urlTransform: UrlTransform = (url, key, node) =>
  key === "src" && node.tagName === "img" && isDataImage(url)
    ? url
    : defaultUrlTransform(url)

/** An image not drawn: a link to it, or only its text inside another link. */
function RemoteImage({
  source,
  alt,
  link,
}: {
  source: string
  alt: string | undefined
  link: (href: string, children: React.ReactNode) => React.ReactNode
}) {
  const insideLink = React.useContext(InsideLink)
  if (source === "" || insideLink) return <span>{alt || source}</span>
  return link(source, alt || source)
}

function markdownComponents(
  onOpenLink: ((href: string) => void) | undefined
): Components {
  const link = (
    href: string | undefined,
    children: React.ReactNode,
    className?: string,
    props?: React.ComponentProps<"a">
  ) => (
    <a
      {...props}
      data-slot="markdown-link"
      className={cn(LINK_CLASS, className)}
      href={href}
      target="_blank"
      rel="noreferrer"
      onClick={(event) => {
        props?.onClick?.(event)
        if (!href || !onOpenLink || event.defaultPrevented) return
        event.preventDefault()
        onOpenLink(href)
      }}
    >
      <InsideLink.Provider value>{children}</InsideLink.Provider>
    </a>
  )
  return {
    a: ({ node, href, children, className, ...props }) =>
      link(href, children, className, props),
    img: ({ node, src, alt, className, ...props }) => {
      const source = typeof src === "string" ? src : ""
      if (isDataImage(source)) {
        return (
          <img
            data-slot="markdown-image"
            className={cn("max-w-full rounded-lg", className)}
            src={source}
            alt={alt}
            {...props}
          />
        )
      }
      return <RemoteImage source={source} alt={alt} link={link} />
    },
    h1: ({ node, className, ...props }) => (
      <h1
        className={cn("mt-6 mb-2 text-3xl font-semibold", className)}
        {...props}
      />
    ),
    h2: ({ node, className, ...props }) => (
      <h2
        className={cn("mt-6 mb-2 text-2xl font-semibold", className)}
        {...props}
      />
    ),
    h3: ({ node, className, ...props }) => (
      <h3
        className={cn("mt-6 mb-2 text-xl font-semibold", className)}
        {...props}
      />
    ),
    h4: ({ node, className, ...props }) => (
      <h4
        className={cn("mt-6 mb-2 text-lg font-semibold", className)}
        {...props}
      />
    ),
    h5: ({ node, className, ...props }) => (
      <h5
        className={cn("mt-6 mb-2 text-base font-semibold", className)}
        {...props}
      />
    ),
    h6: ({ node, className, ...props }) => (
      <h6
        className={cn("mt-6 mb-2 text-sm font-semibold", className)}
        {...props}
      />
    ),
    ul: ({ node, className, ...props }) => (
      <ul
        className={cn(
          "list-inside list-disc whitespace-normal [li_&]:ps-6",
          className
        )}
        {...props}
      />
    ),
    ol: ({ node, className, ...props }) => (
      <ol
        className={cn(
          "list-inside list-decimal whitespace-normal [li_&]:ps-6",
          className
        )}
        {...props}
      />
    ),
    // A task item's checkbox is its marker: no bullet beside it.
    li: ({ node, className, ...props }) => (
      <li
        className={cn(
          "py-1 [&.task-list-item]:list-none [&>input]:me-2 [&>input]:align-middle [&>p]:inline",
          className
        )}
        {...props}
      />
    ),
    blockquote: ({ node, className, ...props }) => (
      <blockquote
        className={cn(
          "my-4 border-s-2 border-border ps-4 text-muted-foreground",
          className
        )}
        {...props}
      />
    ),
    hr: ({ node, className, ...props }) => (
      <hr className={cn("my-6 border-border", className)} {...props} />
    ),
    strong: ({ node, className, ...props }) => (
      <strong className={cn("font-semibold", className)} {...props} />
    ),
    // Inline code; a code block's <code> is reset by its <pre>.
    code: ({ node, className, ...props }) => (
      <code
        className={cn(
          "rounded-full bg-muted px-2 py-0.5 font-mono text-sm [box-decoration-break:clone]",
          className
        )}
        {...props}
      />
    ),
    pre: ({ node, className, ...props }) => (
      <div
        data-slot="markdown-code-block"
        className="my-4 w-full rounded-xl border border-border bg-sidebar p-2"
      >
        <pre
          className={cn(
            "overflow-x-auto rounded-md border border-border bg-background p-4 font-mono text-sm [&>code]:rounded-none [&>code]:bg-transparent [&>code]:p-0",
            className
          )}
          {...props}
        />
      </div>
    ),
    table: ({ node, className, ...props }) => (
      <div
        data-slot="markdown-table"
        className="my-4 flex flex-col gap-2 rounded-lg border border-border bg-sidebar p-2"
      >
        <div className="overflow-x-auto rounded-md border border-border bg-background">
          <table
            className={cn(
              "w-full border-collapse divide-y divide-border",
              className
            )}
            {...props}
          />
        </div>
      </div>
    ),
    thead: ({ node, className, ...props }) => (
      <thead className={cn("bg-muted/80", className)} {...props} />
    ),
    tbody: ({ node, className, ...props }) => (
      <tbody className={cn("divide-y divide-border", className)} {...props} />
    ),
    tr: ({ node, className, ...props }) => (
      <tr className={cn("border-border", className)} {...props} />
    ),
    th: ({ node, className, ...props }) => (
      <th
        className={cn(
          "px-4 py-2 text-start text-sm font-semibold whitespace-nowrap",
          className
        )}
        {...props}
      />
    ),
    td: ({ node, className, ...props }) => (
      <td className={cn("px-4 py-2 text-sm", className)} {...props} />
    ),
  }
}

/**
 * Markdown as Codeg's messages show it. Raw HTML in the text is not
 * rendered; images are drawn only from `data:` URLs (others become links).
 */
function Markdown({ children, className, onOpenLink }: MarkdownProps) {
  const components = React.useMemo(
    () => markdownComponents(onOpenLink),
    [onOpenLink]
  )
  return (
    <div
      data-slot="markdown"
      className={cn(
        "space-y-4 text-sm whitespace-normal [&_li]:text-start [&_ol]:ps-2 [&_ul]:ps-2 [&>*:first-child]:mt-0 [&>*:last-child]:mb-0",
        className
      )}
    >
      <ReactMarkdown
        remarkPlugins={REMARK_PLUGINS}
        components={components}
        urlTransform={urlTransform}
      >
        {children}
      </ReactMarkdown>
    </div>
  )
}

export { Markdown, type MarkdownProps }
