import type { Token } from "markdown-it";
import { parseMarkdown } from "./MarkdownSourceParser.js";

export interface MarkdownChunk {
  readonly answer: string;
  readonly searchableText: string;
  readonly headingPath: readonly string[];
  readonly headingDepth: number;
  readonly chunkIndex: number;
}

interface HeadingEvent {
  readonly line: number;
  readonly level: number;
  readonly label: string;
  readonly tokenIndex: number;
}

interface ActiveHeading {
  readonly level: number;
  readonly label: string;
}

export function createMarkdownChunks(source: string): MarkdownChunk[] {
  const tokens = parseMarkdown(source);
  const headings: HeadingEvent[] = [];

  tokens.forEach((token, tokenIndex) => {
    if (token.type !== "heading_open" || !token.map) {
      return;
    }
    const level = Number(token.tag.slice(1));
    if (!Number.isInteger(level) || level < 1 || level > 6) {
      return;
    }
    const inline = tokens[tokenIndex + 1];
    headings.push({
      line: token.map[0]!,
      level,
      label: inline?.type === "inline"
        ? getInlineText(inline.children ?? []).trim()
        : "",
      tokenIndex,
    });
  });

  const lineStarts = getLineStarts(source);
  const chunks: MarkdownChunk[] = [];
  const activeHeadings: ActiveHeading[] = [];
  let sectionStartLine = 0;
  let sectionStartTokenIndex = 0;
  let sectionHeadingPath: string[] = [];
  let sectionHeadingDepth = 0;

  for (const heading of headings) {
    appendChunk(
      chunks,
      getSourceSlice(source, lineStarts, sectionStartLine, heading.line),
      sectionHeadingPath,
      sectionHeadingDepth,
      tokens.slice(sectionStartTokenIndex, heading.tokenIndex),
    );
    while (activeHeadings.length > 0
        && activeHeadings[activeHeadings.length - 1]!.level >= heading.level) {
      activeHeadings.pop();
    }
    activeHeadings.push({ level: heading.level, label: heading.label });
    sectionHeadingPath = activeHeadings.map((item) => item.label);
    sectionHeadingDepth = heading.level;
    sectionStartLine = heading.line;
    sectionStartTokenIndex = heading.tokenIndex;
  }

  appendChunk(
    chunks,
    getSourceSlice(source, lineStarts, sectionStartLine, lineStarts.length),
    sectionHeadingPath,
    sectionHeadingDepth,
    tokens.slice(sectionStartTokenIndex),
  );
  return chunks;
}

function appendChunk(
  chunks: MarkdownChunk[],
  sourceSlice: string,
  headingPath: readonly string[],
  headingDepth: number,
  sectionTokens: readonly Token[],
): void {
  const answer = trimBoundaryBlankLines(sourceSlice);
  const searchableText = createSearchableText(headingPath, sectionTokens);
  if (answer.trim().length === 0 || searchableText.length === 0) {
    return;
  }
  chunks.push({
    answer,
    searchableText,
    headingPath: Object.freeze([...headingPath]),
    headingDepth,
    chunkIndex: chunks.length,
  });
}

function createSearchableText(
  headingPath: readonly string[],
  sectionTokens: readonly Token[],
): string {
  const firstHeadingIndex = sectionTokens.findIndex((token) => token.type === "heading_open");
  const headingInlineIndex = firstHeadingIndex >= 0
      && sectionTokens[firstHeadingIndex + 1]?.type === "inline"
    ? firstHeadingIndex + 1
    : -1;
  const bodyBlocks: string[] = [];

  sectionTokens.forEach((token, tokenIndex) => {
    if (tokenIndex === headingInlineIndex) {
      return;
    }
    if (token.type === "inline") {
      appendTextBlock(bodyBlocks, getInlineText(token.children ?? []));
    } else if (token.type === "fence" || token.type === "code_block") {
      appendTextBlock(bodyBlocks, token.content);
    }
  });

  const headings = headingPath.map((heading) => heading.trim()).filter(Boolean);
  return [headings.join("\n"), bodyBlocks.join("\n")]
    .filter(Boolean)
    .join("\n");
}

function getInlineText(tokens: readonly Token[]): string {
  return tokens.map((token) => {
    if (token.type === "text" || token.type === "code_inline") {
      return token.content;
    }
    if (token.type === "softbreak" || token.type === "hardbreak") {
      return "\n";
    }
    if (token.type === "image") {
      return getInlineText(token.children ?? []);
    }
    return "";
  }).join("");
}

function appendTextBlock(blocks: string[], text: string): void {
  const block = text.trim();
  if (block.length > 0) {
    blocks.push(block);
  }
}

function getLineStarts(source: string): number[] {
  const lineStarts = [0];
  for (let offset = 0; offset < source.length; offset += 1) {
    if (source.charCodeAt(offset) === 10) {
      lineStarts.push(offset + 1);
    }
  }
  return lineStarts;
}

function getSourceSlice(
  source: string,
  lineStarts: readonly number[],
  startLine: number,
  endLine: number,
): string {
  const start = lineStarts[startLine] ?? source.length;
  const end = lineStarts[endLine] ?? source.length;
  return source.slice(start, end);
}

function trimBoundaryBlankLines(source: string): string {
  const lines = source.split("\n");
  while (lines.length > 0 && lines[0]!.trim().length === 0) {
    lines.shift();
  }
  while (lines.length > 0 && lines[lines.length - 1]!.trim().length === 0) {
    lines.pop();
  }
  return lines.join("\n");
}