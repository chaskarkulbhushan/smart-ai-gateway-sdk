import { describe, expect, it, vi } from "vitest";
import { SmartAIGateway } from "../core/SmartAIGateway.js";
import { FAQSource } from "../sources/FAQSource.js";
import type { KnowledgeSource } from "../sources/KnowledgeSource.js";
import type { EmbeddingService } from "../embeddings/EmbeddingService.js";
import type {
  ProviderAdapter,
  ProviderGenerationRequest,
  ProviderGenerationResult,
} from "../providers/ProviderAdapter.js";

function createEmbeddingService(queryVector: number[]): EmbeddingService {
  return {
    async initialize() {},
    async getEmbedding(text) {
      return text === "faq question" ? [1, 0] : queryVector;
    },
  };
}

function createProvider(): ProviderAdapter {
  return {
    provider: "ollama",
    providerType: "local",
    model: "llama3.3",
    metadata: { endpoint: "http://localhost:11434" },
    generate: vi.fn(async (request: ProviderGenerationRequest): Promise<ProviderGenerationResult> => ({
      answer: "Generated from retrieved evidence.",
      provider: "ollama",
      providerType: "local",
      model: "llama3.3",
      evidenceReferences: request.evidence.map(({ reference }) => reference),
    })),
  };
}

describe("SmartAIGateway generation", () => {
  it("generates only after threshold escalation with non-empty packaged context", async () => {
    const provider = createProvider();
    const gateway = new SmartAIGateway({
      sources: [new FAQSource({
        entries: [{ question: "faq question", answer: "Retrieved answer." }],
        embeddingService: createEmbeddingService([0, 1]),
      })],
      executionMode: "local-ai",
      providers: [provider],
    });

    const result = await gateway.ask("weak query");

    expect(result).toMatchObject({
      answer: "Generated from retrieved evidence.",
      source: "llm",
      confidence: 0.5,
      reason: "Generated answer",
      generation: {
        executionMode: "local-ai",
        attempted: true,
        outcome: "success",
        provider: "ollama",
        providerType: "local",
        model: "llama3.3",
        attempts: [{ provider: "ollama", providerType: "local", outcome: "success" }],
        evidenceReferences: ["FAQSource:faq%3A0"],
      },
    });
    expect(result.confidence).toBe(0.5);
    expect(result.generation).not.toHaveProperty("credentials");
    expect(result.generation).not.toHaveProperty("apiKey");
    expect(provider.generate).toHaveBeenCalledOnce();
    expect(provider.generate).toHaveBeenCalledWith(expect.objectContaining({
      query: "weak query",
      evidence: [expect.objectContaining({ evidence: "Retrieved answer." })],
      execution: expect.objectContaining({ mode: "local-ai" }),
    }));
  });

  it("returns a threshold-qualified local answer without invoking a provider", async () => {
    const provider = createProvider();
    const gateway = new SmartAIGateway({
      sources: [new FAQSource({
        entries: [{ question: "faq question", answer: "Local answer." }],
        embeddingService: createEmbeddingService([1, 0]),
      })],
      executionMode: "hybrid",
      providers: [provider],
    });

    const result = await gateway.ask("strong query");

    expect(result).toMatchObject({ answer: "Local answer.", source: "local" });
    expect(result).not.toHaveProperty("generation");
    expect(provider.generate).not.toHaveBeenCalled();
  });

  it("does not invoke configured providers in the default retrieval-only mode", async () => {
    const provider = createProvider();
    const gateway = new SmartAIGateway({
      sources: [new FAQSource({
        entries: [{ question: "faq question", answer: "Retrieved answer." }],
        embeddingService: createEmbeddingService([0, 1]),
      })],
      providers: [provider],
    });

    const result = await gateway.ask("weak query");

    expect(result).toMatchObject({ answer: "", source: "llm", confidence: 0.5 });
    expect(result).not.toHaveProperty("generation");
    expect(provider.generate).not.toHaveBeenCalled();
  });

  it("packages only qualifying evidence with consecutive context ranks", async () => {
    const provider = createProvider();
    const faq = new FAQSource({
      entries: [
        { question: "strong faq", answer: "Strong evidence." },
        { question: "weak faq", answer: "Weak evidence." },
      ],
      embeddingService: {
        async initialize() {},
        async getEmbedding(text: string) {
          if (text === "strong faq") return [0.8, 0.6];
          if (text === "weak faq") return [0, 1];
          return [1, 0];
        },
      },
    });
    const gateway = new SmartAIGateway({
      sources: [faq],
      threshold: 0.95,
      executionMode: "local-ai",
      providers: [provider],
      retrievalContext: { topK: 2, minConfidence: 0.70 },
    });

    const result = await gateway.ask("strong query");

    expect(result.generation).toMatchObject({ attempted: true, outcome: "success" });
    expect(provider.generate).toHaveBeenCalledWith(expect.objectContaining({
      evidence: [expect.objectContaining({
        evidence: "Strong evidence.",
        contextRank: 1,
        confidence: 0.9,
      })],
    }));
    const request = vi.mocked(provider.generate).mock.calls[0]?.[0];
    expect(request?.evidence).toHaveLength(1);
    expect(request?.evidence.map(({ evidence }) => evidence)).not.toContain("Weak evidence.");
  });

  it("does not attempt generation when relevance filtering removes all evidence", async () => {
    const provider = createProvider();
    const gateway = new SmartAIGateway({
      sources: [new FAQSource({
        entries: [{ question: "faq question", answer: "Filtered evidence." }],
        embeddingService: createEmbeddingService([0, 1]),
      })],
      executionMode: "local-ai",
      providers: [provider],
      retrievalContext: { minConfidence: 1 },
    });

    const result = await gateway.ask("weak query");

    expect(result).toMatchObject({
      answer: "",
      source: "llm",
      generation: { attempted: false, outcome: "not_attempted" },
    });
    expect(result.generation).not.toHaveProperty("attempts");
    expect(provider.generate).not.toHaveBeenCalled();
    expect(gateway.getMetrics()).toMatchObject({
      totalQueries: 1,
      llmFallbacks: 1,
      localAnswers: 0,
    });
  });

  it("does not attempt generation when opted-in retrieval has no context evidence", async () => {
    const provider = createProvider();
    const source: KnowledgeSource = {
      async initialize() {},
      async search() { return { answer: "Weak answer", confidence: 0.5 }; },
      getName() { return "non-context-source"; },
    };
    const gateway = new SmartAIGateway({
      sources: [source],
      executionMode: "local-ai",
      providers: [provider],
    });

    const result = await gateway.ask("query");

    expect(result).toMatchObject({
      answer: "",
      source: "llm",
      generation: { attempted: false, outcome: "not_attempted" },
    });
    expect(provider.generate).not.toHaveBeenCalled();
  });

  it("falls back from a failed local provider to a remote provider in hybrid mode", async () => {
    const localProvider: ProviderAdapter = {
      provider: "ollama",
      providerType: "local",
      metadata: {},
      async generate() { throw new Error("local unavailable"); },
    };
    const remoteProvider: ProviderAdapter = {
      provider: "azure-openai",
      providerType: "remote",
      metadata: {},
      async generate() {
        return { answer: "Remote generated answer", provider: "azure-openai", providerType: "remote", model: "gpt-4.1" };
      },
    };
    const gateway = new SmartAIGateway({
      sources: [new FAQSource({
        entries: [{ question: "faq question", answer: "Retrieved answer." }],
        embeddingService: createEmbeddingService([0, 1]),
      })],
      executionMode: "hybrid",
      providers: [localProvider, remoteProvider],
    });

    await expect(gateway.ask("weak query")).resolves.toMatchObject({
      answer: "Remote generated answer",
      source: "llm",
      generation: {
        outcome: "success",
        provider: "azure-openai",
        providerType: "remote",
        model: "gpt-4.1",
        attempts: [
          { provider: "ollama", providerType: "local", outcome: "provider_error" },
          { provider: "azure-openai", providerType: "remote", outcome: "success" },
        ],
      },
    });
  });

  it("times out a hung local provider and proceeds to the next eligible provider", async () => {
    let capturedSignal: AbortSignal | undefined;
    const hungProvider: ProviderAdapter = {
      provider: "hung-local",
      providerType: "local",
      metadata: {},
      generate: vi.fn((request: ProviderGenerationRequest): Promise<ProviderGenerationResult> => {
        capturedSignal = request.execution.signal;
        return new Promise<ProviderGenerationResult>(() => {});
      }),
    };
    const nextProvider: ProviderAdapter = {
      provider: "next-local",
      providerType: "local",
      metadata: {},
      async generate() {
        return { answer: "Fallback answer", provider: "next-local", providerType: "local" };
      },
    };
    const gateway = new SmartAIGateway({
      sources: [new FAQSource({
        entries: [{ question: "faq question", answer: "Retrieved answer." }],
        embeddingService: createEmbeddingService([0, 1]),
      })],
      executionMode: "local-ai",
      generation: { timeoutMs: 5 },
      providers: [hungProvider, nextProvider],
    });

    await expect(gateway.ask("weak query")).resolves.toMatchObject({
      answer: "Fallback answer",
      generation: {
        outcome: "success",
        provider: "next-local",
        attempts: [
          { provider: "hung-local", providerType: "local", outcome: "timeout" },
          { provider: "next-local", providerType: "local", outcome: "success" },
        ],
      },
    });
    expect(capturedSignal?.aborted).toBe(true);
  });

  it("returns standard escalation metadata after every provider fails or returns invalid output", async () => {
    const failure = new Error("secret-bearing provider response");
    const throwingProvider: ProviderAdapter = {
      provider: "broken-local",
      providerType: "local",
      metadata: {},
      async generate() { throw failure; },
    };
    const invalidProvider: ProviderAdapter = {
      provider: "invalid-local",
      providerType: "local",
      metadata: {},
      async generate() {
        return { answer: " ", provider: "invalid-local", providerType: "local" };
      },
    };
    const gateway = new SmartAIGateway({
      sources: [new FAQSource({
        entries: [{ question: "faq question", answer: "Retrieved answer." }],
        embeddingService: createEmbeddingService([0, 1]),
      })],
      executionMode: "local-ai",
      providers: [throwingProvider, invalidProvider],
    });

    const result = await gateway.ask("weak query");

    expect(result).toMatchObject({
      answer: "",
      source: "llm",
      confidence: 0.5,
      generation: {
        executionMode: "local-ai",
        attempted: true,
        outcome: "failure",
        attempts: [
          { provider: "broken-local", providerType: "local", outcome: "provider_error" },
          { provider: "invalid-local", providerType: "local", outcome: "invalid_response" },
        ],
      },
    });
    expect(JSON.stringify(result)).not.toContain("secret-bearing provider response");
    expect(result.generation).not.toHaveProperty("credentials");
  });
});