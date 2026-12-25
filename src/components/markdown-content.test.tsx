// @vitest-environment jsdom

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { convertFileSrc } from "@tauri-apps/api/core";
import { openUrl } from "@/lib/api";
import { MarkdownContent } from "./markdown-content";

vi.mock("@/lib/api", () => ({
  openUrl: vi.fn(),
}));

vi.mock("@tauri-apps/api/core", () => ({
  convertFileSrc: vi.fn((url, protocol) => `${protocol}://localhost/${encodeURIComponent(url)}`),
}));

describe("MarkdownContent", () => {
  beforeEach(() => {
    vi.mocked(openUrl).mockReset();
    vi.mocked(convertFileSrc).mockClear();
  });

  it("renders plain replies as paragraphs and keeps inline formatting on updates", () => {
    const { container, rerender } = render(<MarkdownContent content="收到，继续执行！ " />);
    expect(container.querySelector(".session-markdown > p")?.textContent).toBe("收到，继续执行！");
    rerender(<MarkdownContent content="Now **ready**" />);
    expect(container.querySelector("strong")?.textContent).toBe("ready");
  });

  it("renders GFM tables, highlighted code, and math", () => {
    const { container } = render(
      <MarkdownContent
        content={[
          "## Markdown heading",
          "",
          "**Bold text** and `inline code`",
          "",
          "| Feature | Status |",
          "| --- | --- |",
          "| Table | Ready |",
          "",
          "```typescript",
          "const answer = 42;",
          "```",
          "",
          "$$",
          "E = mc^2",
          "$$",
        ].join("\n")}
      />,
    );

    expect(screen.getByRole("heading", { name: "Markdown heading" })).toBeInTheDocument();
    expect(screen.getByText("Bold text").tagName).toBe("STRONG");
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(container.querySelector("code.language-typescript.hljs .hljs-keyword")).toHaveTextContent("const");
    expect(container.querySelector(".katex-display")).toBeInTheDocument();
  });

  it("opens screenshots and project documents as local files in a session", async () => {
    vi.mocked(openUrl).mockResolvedValue();
    render(<MarkdownContent sessionCwd="/work/My project" content={
      "[查看运营后台截图](</tmp/camel-care-ads-staff.png>) · [查看运营手册和部署说明](docs/ads.md) · [Site](https://example.com)"
    } />);

    await userEvent.click(screen.getByRole("link", { name: "查看运营后台截图" }));
    await userEvent.click(screen.getByRole("link", { name: "查看运营手册和部署说明" }));
    await userEvent.click(screen.getByRole("link", { name: "Site" }));
    expect(vi.mocked(openUrl).mock.calls).toEqual([
      ["file:///tmp/camel-care-ads-staff.png"],
      ["file:///work/My%20project/docs/ads.md"],
      ["https://example.com/"],
    ]);
  });

  it("keeps absolute links usable without a session directory and skips unresolved or unsafe links", async () => {
    vi.mocked(openUrl).mockResolvedValue();
    render(<MarkdownContent sessionCwd={null} content={
      "[Missing base](docs/ads.md) [Unsafe](javascript:alert) [Screenshot](</tmp/staff view.png>)"
    } />);

    for (const label of ["Missing base", "Unsafe", "Screenshot"]) {
      await userEvent.click(screen.getByText(label));
    }
    expect(vi.mocked(openUrl).mock.calls).toEqual([["file:///tmp/staff%20view.png"]]);
  });

  it("resolves Windows project links and preserves encoded filenames", () => {
    render(<MarkdownContent sessionCwd={"C:\\work\\project #1"} content={
      "[Manual](./docs/ads%20guide.md) [Screenshot](D:/tmp/staff.png)"
    } />);
    expect(screen.getByText("Manual")).toHaveAttribute("href", "file:///C:/work/project%20%231/docs/ads%20guide.md");
    expect(screen.getByText("Screenshot")).toHaveAttribute("href", "file:///D:/tmp/staff.png");
  });

  it("loads local Markdown images from the session directory without rewriting web images", () => {
    render(<MarkdownContent sessionCwd="/My project" content={
      "![镜头01审核预览](./work/audit_C-view.png) ![Photo](</tmp/photo 2.png>) ![Site](https://example.com/image.png)"
    } />);
    expect(screen.getByAltText("镜头01审核预览").getAttribute("src")).toMatch(/^session-image:/);
    expect(vi.mocked(convertFileSrc).mock.calls).toEqual([
      ["file:///My%20project/work/audit_C-view.png", "session-image"],
      ["file:///tmp/photo%202.png", "session-image"],
    ]);
    expect(screen.getByAltText("Site")).toHaveAttribute("src", "https://example.com/image.png");
  });

  it("keeps raw HTML inert and opens external links outside the webview", async () => {
    vi.mocked(openUrl).mockResolvedValue();
    const { container } = render(
      <MarkdownContent content={'<img src="x" onerror="alert(1)">\n\n[Example](https://example.com)'} />,
    );

    expect(container.querySelector("img")).not.toBeInTheDocument();
    expect(container).toHaveTextContent('<img src="x" onerror="alert(1)">');
    const link = screen.getByRole("link", { name: "Example" });
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noreferrer");

    await userEvent.click(link);

    expect(openUrl).toHaveBeenCalledWith("https://example.com/");
  });
});

it("renders session diagrams, follows theme changes and leaves other code alone", async () => {
  const media = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal("matchMedia", () => media);
  try {
    const content = [
      "```mermaid\nflowchart TD\nA[开始] --> B[结束]\n```",
      "```\ngraph LR\nA --> B\n```",
      "```text\nflowchart TD\nA --> B\n```",
      "`flowchart TD`",
    ].join("\n\n");
    const { container, rerender } = render(<MarkdownContent content={content} />);
    expect(container.querySelectorAll("pre")).toHaveLength(3);
    rerender(<MarkdownContent content={content} sessionCwd={null} />);
    await waitFor(() => expect(container.querySelectorAll("img")).toHaveLength(2));
    expect(container.querySelectorAll("pre")).toHaveLength(1);
    expect(container.querySelector("code.language-text")).toBeInTheDocument();
    const light = container.querySelector("img")!.src;
    expect(decodeURIComponent(light)).toContain("开始");
    media.matches = true;
    media.dispatchEvent(new Event("change"));
    await waitFor(() => expect(container.querySelector("img")!.src).not.toBe(light));
  } finally {
    vi.unstubAllGlobals();
  }
});
