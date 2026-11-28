import MarkdownIt, { type Token } from "markdown-it";

const parser = new MarkdownIt({
  html: false,
  linkify: false,
  typographer: false,
});

export function parseMarkdown(source: string): Token[] {
  return parser.parse(source, {});
}