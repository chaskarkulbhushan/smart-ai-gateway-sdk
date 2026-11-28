import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { MarkdownSource as EsmMarkdownSource } from "smart-ai-gateway-sdk";

const require = createRequire(import.meta.url);
const commonJsSdk = require("smart-ai-gateway-sdk");

assert.equal(new EsmMarkdownSource({ documents: [] }).getName(), "MarkdownSource");
assert.equal(new commonJsSdk.MarkdownSource({ documents: [] }).getName(), "MarkdownSource");
assert.deepEqual(Object.keys(commonJsSdk).sort(), [
  "BrowserEmbeddingService",
  "FAQSource",
  "JsonSource",
  "MarkdownSource",
  "SmartAIGateway",
]);
assert.equal("DefaultSemanticRetriever" in commonJsSdk, false);
assert.equal("parseMarkdown" in commonJsSdk, false);