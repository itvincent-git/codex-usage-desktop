import { memo, useState, type ComponentPropsWithoutRef, type MouseEvent } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import hljs from "highlight.js/lib/core";
import bash from "highlight.js/lib/languages/bash";
import css from "highlight.js/lib/languages/css";
import diff from "highlight.js/lib/languages/diff";
import javascript from "highlight.js/lib/languages/javascript";
import json from "highlight.js/lib/languages/json";
import markdown from "highlight.js/lib/languages/markdown";
import python from "highlight.js/lib/languages/python";
import rust from "highlight.js/lib/languages/rust";
import sql from "highlight.js/lib/languages/sql";
import typescript from "highlight.js/lib/languages/typescript";
import xml from "highlight.js/lib/languages/xml";
import yaml from "highlight.js/lib/languages/yaml";
import ReactMarkdown, { defaultUrlTransform } from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { openUrl } from "@/lib/api";
import { SessionCodeBlock } from "./mermaid-diagram";
import "katex/dist/katex.min.css";

type MarkdownContentProps = {
  content: string;
  sessionCwd?: string | null;
};

const HIGHLIGHT_LANGUAGES = {
  bash,
  css,
  diff,
  javascript,
  json,
  markdown,
  python,
  rust,
  sql,
  typescript,
  xml,
  yaml,
};

const LANGUAGE_ALIASES: Record<string, keyof typeof HIGHLIGHT_LANGUAGES> = {
  html: "xml",
  js: "javascript",
  jsx: "javascript",
  md: "markdown",
  py: "python",
  rs: "rust",
  sh: "bash",
  shell: "bash",
  ts: "typescript",
  tsx: "typescript",
  yml: "yaml",
  zsh: "bash",
};

for (const [name, language] of Object.entries(HIGHLIGHT_LANGUAGES)) {
  hljs.registerLanguage(name, language);
}

function MarkdownCode({ className, children }: ComponentPropsWithoutRef<"code">) {
  const match = /language-([\w-]+)/.exec(className ?? "");
  if (!match) return <code className={className}>{children}</code>;

  const requestedLanguage = match[1].toLowerCase();
  const language = LANGUAGE_ALIASES[requestedLanguage] ?? requestedLanguage;
  if (!hljs.getLanguage(language)) return <code className={className}>{children}</code>;

  const code = String(children).replace(/\n$/, "");
  return (
    <code
      className={`${className ?? ""} hljs`}
      dangerouslySetInnerHTML={{ __html: hljs.highlight(code, { language }).value }}
    />
  );
}

function sessionLink(href: string, cwd: string | null) {
  if (!href || /^[?#]/.test(href)) return "";
  if (href.startsWith("//")) return "https:" + href;
  if (/^[a-z]:\//i.test(href)) return "file:///" + href;
  if (/^file:\/\/\//i.test(href)) return new URL(href).href;
  if (/^[a-z][\w+.-]*:/i.test(href)) return defaultUrlTransform(href);

  // Resolve before the webview can attach its own origin to a filesystem path.
  const base = new URL("file:///");
  if (cwd && /^(\/|[a-z]:[\\/])/i.test(cwd)) {
    base.pathname = cwd.replaceAll("%", "%25").replace(/[\\/]+$/, "") + "/";
  } else if (!href.startsWith("/")) {
    return "";
  }
  return new URL(href, base).href;
}

function MarkdownContentComponent({ content, sessionCwd }: MarkdownContentProps) {
  const [linkError, setLinkError] = useState<string | null>(null);
  function openMarkdownLink(event: MouseEvent<HTMLAnchorElement>) {
    event.preventDefault();
    if (!event.currentTarget.getAttribute("href")) return;
    setLinkError(null);
    void openUrl(event.currentTarget.href).catch((error) => setLinkError(String(error)));
  }

  // A single plain paragraph needs no Markdown, math or highlighting plugins.
  // Keep punctuation that could start lists, links or inline markup on the parser path.
  if (/^[\p{L}\p{N}][\p{L}\p{N}\p{M} ,!?，。！？、；：]*$/u.test(content)) {
    return <div className="session-markdown"><p>{content.trimEnd()}</p></div>;
  }
  return (
    <div className="session-markdown">
      <ReactMarkdown
        urlTransform={(url, key, node) => {
          if (sessionCwd === undefined || (key !== "href" && node.tagName !== "img")) return defaultUrlTransform(url);
          const resolved = sessionLink(url, sessionCwd);
          return key === "src" && resolved.startsWith("file:") ? convertFileSrc(resolved, "session-image") : resolved;
        }}
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[
          [rehypeKatex, { strict: false }],
        ]}
        components={{
          img: ({ src, alt, title }) => src
            ? <img src={src} alt={alt} title={title} loading="lazy" className="max-w-full h-auto" />
            : alt,
          a: ({ children, ...props }: ComponentPropsWithoutRef<"a">) => (
            <a {...props} target="_blank" rel="noreferrer" onClick={openMarkdownLink}>
              {children}
            </a>
          ),
          table: ({ children, ...props }: ComponentPropsWithoutRef<"table">) => (
            <div className="session-markdown-table">
              <table {...props}>{children}</table>
            </div>
          ),
          pre: sessionCwd === undefined ? "pre" : SessionCodeBlock,
          code: MarkdownCode,
        }}
      >
        {content}
      </ReactMarkdown>
      {linkError && <p role="alert" className="text-sm text-destructive">{linkError}</p>}
    </div>
  );
}

export const MarkdownContent = memo(MarkdownContentComponent);
