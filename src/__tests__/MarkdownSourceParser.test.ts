import { describe, expect, it } from "vitest";
import { parseMarkdown } from "../sources/MarkdownSourceParser.js";

describe("MarkdownSource parser adapter", () => {
  it("returns source-mapped block and inline tokens without rendering", () => {
    const source = [
      "# Guide",
      "",
      "Text **bold** and `inline` [link](https://example.test).",
      "",
      "- first",
      "- second",
      "",
      "```ts",
      "const answer = 42;",
      "```",
    ].join("\n");
    const tokens = parseMarkdown(source);
    const heading = tokens.find((token) => token.type === "heading_open");
    const paragraph = tokens.find(
      (token) => token.type === "inline" && token.content.startsWith("Text "),
    );
    const list = tokens.find((token) => token.type === "bullet_list_open");
    const fence = tokens.find((token) => token.type === "fence");

    expect(heading?.map).toEqual([0, 1]);
    expect(paragraph?.map).toEqual([2, 3]);
    expect(paragraph?.children?.map((token) => token.type)).toEqual([
      "text",
      "strong_open",
      "text",
      "strong_close",
      "text",
      "code_inline",
      "text",
      "link_open",
      "text",
      "link_close",
      "text",
    ]);
    expect(list?.map).toEqual([4, 7]);
    expect(fence).toMatchObject({
      type: "fence",
      map: [7, 10],
      info: "ts",
      content: "const answer = 42;\n",
    });
  });

  it("maps ATX and setext headings while ignoring heading syntax inside fences", () => {
    const source = [
      "# Guide",
      "",
      "Architecture",
      "------------",
      "",
      "## Child",
      "",
      "```ts",
      "## Not a heading",
      "```",
    ].join("\n");
    const tokens = parseMarkdown(source);
    const headings = tokens.filter((token) => token.type === "heading_open");
    const fence = tokens.find((token) => token.type === "fence");

    expect(headings.map((token) => ({ tag: token.tag, map: token.map }))).toEqual([
      { tag: "h1", map: [0, 1] },
      { tag: "h2", map: [2, 4] },
      { tag: "h2", map: [5, 6] },
    ]);
    expect(fence).toMatchObject({
      map: [7, 10],
      info: "ts",
      content: "## Not a heading\n",
    });
  });

  it("treats an unclosed fence as code and accepts unmatched delimiters", () => {
    const source = [
      "# Code",
      "",
      "```ts",
      "const value = 1;",
      "## Still code",
      "",
      "**unfinished",
    ].join("\n");
    const tokens = parseMarkdown(source);
    const headings = tokens.filter((token) => token.type === "heading_open");
    const fence = tokens.find((token) => token.type === "fence");
    const malformedTokens = parseMarkdown("**unfinished");
    const malformedInline = malformedTokens.find((token) => token.type === "inline");

    expect(headings.map((token) => token.tag)).toEqual(["h1"]);
    expect(fence?.map).toEqual([2, 7]);
    expect(fence?.content).toContain("## Still code");
    expect(fence?.content).toContain("**unfinished");
    expect(malformedInline?.children?.map((token) => token.type)).toEqual(["text"]);
  });
});