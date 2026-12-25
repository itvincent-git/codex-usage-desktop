import { useEffect, useState, type ReactNode } from "react";
import type { Components } from "react-markdown";

export const SessionCodeBlock: Components["pre"] = ({ node, children }) => {
  const fallback = <pre>{children}</pre>;
  const code = node?.children[0];
  if (code?.type !== "element" || code.tagName !== "code") return fallback;
  const text = code.children[0];
  if (text?.type !== "text") return fallback;

  const language = String(code.properties.className ?? "").toLowerCase();
  const source = text.value.trim();
  if (language !== "language-mermaid" && (language || !/^(?:flowchart|graph)\s+(?:TD|TB|BT|LR|RL)\b/.test(source))) {
    return fallback;
  }
  return <MermaidDiagram key={source} source={source}>{fallback}</MermaidDiagram>;
};

function MermaidDiagram({ source, children }: { source: string; children: ReactNode }) {
  const [src, setSrc] = useState<string>();

  useEffect(() => {
    const theme = window.matchMedia("(prefers-color-scheme: dark)");
    let revision = 0;
    async function draw() {
      const current = ++revision;
      try {
        const { render } = await import("mermaid");
        if (current !== revision) return;
        const { svg } = await render("diagram", source, {
          config: {
            securityLevel: "strict",
            theme: theme.matches ? "dark" : "default",
            flowchart: { useMaxWidth: false },
          },
        });
        if (current === revision) setSrc("data:image/svg+xml," + encodeURIComponent(svg));
      } catch {
        if (current === revision) setSrc(undefined);
      }
    }
    void draw();
    theme.addEventListener("change", draw);
    return () => {
      revision++;
      theme.removeEventListener("change", draw);
    };
  }, [source]);

  if (!src) return children;
  return (
    <div className="my-3 overflow-x-auto">
      <img className="mx-auto max-w-none" src={src} alt={source} onError={() => setSrc(undefined)} />
    </div>
  );
}
