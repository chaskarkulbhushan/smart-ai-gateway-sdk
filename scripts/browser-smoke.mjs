import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const bundleUrl = new URL("../dist/browser-check/MarkdownSource.mjs", import.meta.url);
const bundle = await readFile(bundleUrl, "utf8");
assert.equal(/\brequire\s*\(/.test(bundle), false);
assert.equal(/from\s+["']node:/.test(bundle), false);

const sdk = await import(bundleUrl.href);
const source = new sdk.MarkdownSource({
  documents: [{ content: "# Browser\n\nMarkdown parser loaded." }],
  embeddingService: {
    async initialize() {},
    async getEmbedding() { return [1, 0]; },
  },
});

assert.equal(source.getName(), "MarkdownSource");