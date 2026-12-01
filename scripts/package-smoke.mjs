import assert from "node:assert/strict";
import { createRequire } from "node:module";
import * as esmSdk from "smart-ai-gateway-sdk";
const EsmMarkdownSource = esmSdk.MarkdownSource;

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
for (const internalName of [
  "RetrievalContext",
  "ContextMatch",
  "ContextDiagnostics",
  "collectRetrievalContext",
  "registerContextSource",
  "resolveContextSources",
]) {
  assert.equal(internalName in esmSdk, false);
  assert.equal(internalName in commonJsSdk, false);
}