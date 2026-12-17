import assert from "node:assert/strict";
import { createRequire } from "node:module";
import * as esmSdk from "smart-ai-gateway-sdk";
const EsmMarkdownSource = esmSdk.MarkdownSource;

const require = createRequire(import.meta.url);
const commonJsSdk = require("smart-ai-gateway-sdk");

assert.equal(new EsmMarkdownSource({ documents: [] }).getName(), "MarkdownSource");
assert.equal(new commonJsSdk.MarkdownSource({ documents: [] }).getName(), "MarkdownSource");
assert.deepEqual(Object.keys(commonJsSdk).sort(), [
  "AzureOpenAIAdapter",
  "BrowserEmbeddingService",
  "FAQSource",
  "JsonSource",
  "MarkdownSource",
  "OllamaAdapter",
  "SmartAIGateway",
  "WebLLMAdapter",
]);
assert.equal("DefaultSemanticRetriever" in commonJsSdk, false);
assert.equal("parseMarkdown" in commonJsSdk, false);
assert.equal(typeof esmSdk.OllamaAdapter, "function");
assert.equal(typeof esmSdk.AzureOpenAIAdapter, "function");
assert.equal(typeof commonJsSdk.OllamaAdapter, "function");
assert.equal(typeof commonJsSdk.AzureOpenAIAdapter, "function");
assert.equal(new esmSdk.WebLLMAdapter({ model: "model-id" }).providerType, "local");
assert.equal(new commonJsSdk.WebLLMAdapter({ model: "model-id" }).providerType, "local");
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