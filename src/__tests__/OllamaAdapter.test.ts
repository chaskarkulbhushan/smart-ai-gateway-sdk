import { describe, expect, it, vi } from "vitest";
import { OllamaAdapter } from "../providers/OllamaAdapter.js";
import type { ProviderGenerationRequest } from "../providers/ProviderAdapter.js";

const request: ProviderGenerationRequest = {
  query: "How do I reset my password?",
  evidence: [{
    reference: "FAQSource:faq%3A0",
    evidence: "Use the reset link on the sign-in page.",
    sourceName: "FAQSource",
    documentId: "faq:0",
    sourceRank: 1,
    contextRank: 1,
    score: 0.8,
    confidence: 0.9,
  }],
  execution: {
    mode: "local-ai",
    timeoutMs: 3000,
    temperature: 0.2,
    maxTokens: 200,
  },
};

describe("OllamaAdapter", () => {
  it("sends a non-streaming evidence-grounded request and normalizes the response", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response(JSON.stringify({
      model: "llama3.3",
      message: { content: "Use the reset link." },
    }), { status: 200, headers: { "content-type": "application/json" } }));
    const adapter = new OllamaAdapter({
      endpoint: "http://localhost:11434/",
      model: "llama3.3",
      fetch,
    });

    await expect(adapter.generate(request)).resolves.toEqual({
      answer: "Use the reset link.",
      provider: "ollama",
      providerType: "local",
      model: "llama3.3",
    });
    expect(adapter.metadata).toEqual({ endpoint: "http://localhost:11434" });
    expect(fetch).toHaveBeenCalledOnce();
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe("http://localhost:11434/api/chat");
    expect(init).toMatchObject({ method: "POST" });
    expect(JSON.parse(String(init?.body))).toEqual({
      model: "llama3.3",
      stream: false,
      messages: [
        {
          role: "system",
          content: "Answer using only the supplied evidence. If it is insufficient, say so. Do not invent citations.",
        },
        {
          role: "user",
          content: "Question:\nHow do I reset my password?\n\nEvidence:\n[FAQSource:faq%3A0] Use the reset link on the sign-in page.",
        },
      ],
      options: { temperature: 0.2, num_predict: 200 },
    });
    expect(adapter.providerType).toBe("local");
  });

  it("rejects endpoint credentials to keep them out of provider metadata", () => {
    expect(() => new OllamaAdapter({
      endpoint: "http://user:secret@localhost:11434",
      model: "llama3.3",
      fetch: vi.fn(),
    })).toThrow("Ollama endpoint must be an HTTP(S) URL without credentials or query values.");
  });
});