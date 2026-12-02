import { describe, expect, it } from "vitest";
import type {
  ProviderAdapter,
  ProviderGenerationRequest,
  ProviderGenerationResult,
} from "../providers/ProviderAdapter.js";

const request: ProviderGenerationRequest = {
  query: "How do I reset my password?",
  evidence: [{
    reference: "faq:reset",
    evidence: "Use the reset link on the sign-in page.",
    sourceName: "FAQSource",
    documentId: "faq:reset",
    sourceRank: 1,
    contextRank: 1,
    score: 0.9,
    confidence: 0.95,
  }],
  execution: { mode: "local-ai", timeoutMs: 5000 },
};

const adapter: ProviderAdapter = {
  provider: "ollama",
  providerType: "local",
  model: "llama3.3",
  metadata: { endpoint: "http://localhost:11434" },
  async generate(generationRequest) {
    return {
      answer: `Generated for ${generationRequest.query}`,
      provider: "ollama",
      providerType: "local",
      model: "llama3.3",
      evidenceReferences: generationRequest.evidence.map(({ reference }) => reference),
    };
  },
};

describe("ProviderAdapter contract", () => {
  it("declares provider identity and locality and normalizes generation output", async () => {
    const result: ProviderGenerationResult = await adapter.generate(request);

    expect(adapter).toMatchObject({ provider: "ollama", providerType: "local" });
    expect(result).toEqual({
      answer: "Generated for How do I reset my password?",
      provider: "ollama",
      providerType: "local",
      model: "llama3.3",
      evidenceReferences: ["faq:reset"],
    });
  });
});