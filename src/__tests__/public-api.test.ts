import { describe, expect, it, vi } from "vitest";
import {
  BrowserEmbeddingService,
  AzureOpenAIAdapter,
  FAQSource,
  JsonSource,
  MarkdownSource,
  OllamaAdapter,
  SmartAIGateway,
} from "../index.js";
import * as publicApi from "../index.js";
import type {
  AnswerStrategy,
  AskResult,
  EmbeddingService,
  FAQEntry,
  GeneratedAnswerMetadata,
  GatewayMetrics,
  JsonRecord,
  JsonSourceDiagnostic,
  JsonSourceOptions,
  JsonValue,
  KnowledgeResult,
  KnowledgeSource,
  MarkdownDocument,
  MarkdownSourceOptions,
  RetrievalContext,
  RetrievalContextOptions,
  SmartAIGatewayOptions,
} from "../index.js";

class ConsumerSource implements KnowledgeSource {
  async initialize(): Promise<void> {}

  async search(_query: string): Promise<KnowledgeResult | null> {
    return null;
  }

  getName(): string {
    return "ConsumerSource";
  }
}

describe("public SDK entry point", () => {
  it("exports constructible APIs and resolves public contracts", () => {
    const embeddingService: EmbeddingService = {
      async initialize(): Promise<void> {},
      async getEmbedding(_text: string): Promise<number[]> {
        return [1, 0];
      },
    };
    const entries: FAQEntry[] = [
      { question: "Question", answer: "Answer" },
    ];
    const faqSource = new FAQSource({ entries, embeddingService });
    const records: JsonRecord[] = [{ product: { name: "Billing" }, answer: "Available" }];
    const value: JsonValue = [records[0]!, null];
    const jsonOptions: JsonSourceOptions = {
      records,
      searchableFields: ["product.name"],
      answerField: "answer",
      embeddingService,
      invalidRecordPolicy: "skip",
      retainRecord: true,
    };
    const diagnostic: JsonSourceDiagnostic = { recordIndex: 0, code: "invalid_answer" };
    const jsonSource: KnowledgeSource = new JsonSource(jsonOptions);
    const markdownDocuments: MarkdownDocument[] = [
      { id: "guide", content: "# Guide", reference: "guide.md", metadata: { team: "platform" } },
    ];
    const markdownOptions: MarkdownSourceOptions = { documents: markdownDocuments, embeddingService };
    const markdownSource: KnowledgeSource = new MarkdownSource(markdownOptions);
    const options: SmartAIGatewayOptions = {
      threshold: 0.85,
      sources: [faqSource, jsonSource, markdownSource, new ConsumerSource()],
    };
    const gateway = new SmartAIGateway(options);
    const browserEmbeddingService = new BrowserEmbeddingService();
    const ollamaAdapter = new OllamaAdapter({
      endpoint: "http://localhost:11434",
      model: "llama3.3",
      fetch: vi.fn(),
    });
    const azureAdapter = new AzureOpenAIAdapter({
      endpoint: "https://example.openai.azure.com",
      deployment: "support-chat",
      apiVersion: "2024-10-21",
      credential: { type: "bearer", getCredential: async () => "test-token" },
      fetch: vi.fn(),
    });
    const askResult: AskResult = {
      answer: "",
      source: "llm",
      confidence: 0,
      reason: "No local answer found",
      processingTimeMs: 0,
    };
    const generatedMetadata: GeneratedAnswerMetadata = {
      executionMode: "local-ai",
      attempted: true,
      outcome: "success",
      provider: "ollama",
      providerType: "local",
      model: "llama3.3",
      evidenceReferences: ["FAQSource:faq%3A0"],
    };
    const metrics: GatewayMetrics = gateway.getMetrics();

    expect(browserEmbeddingService).toBeInstanceOf(BrowserEmbeddingService);
    expect(ollamaAdapter).toBeInstanceOf(OllamaAdapter);
    expect(azureAdapter).toBeInstanceOf(AzureOpenAIAdapter);
    expect(faqSource).toBeInstanceOf(FAQSource);
    expect(jsonSource.getName()).toBe("JsonSource");
    expect(markdownSource).toBeInstanceOf(MarkdownSource);
    expect(markdownSource.getName()).toBe("MarkdownSource");
    expect(value).toHaveLength(2);
    expect(diagnostic.code).toBe("invalid_answer");
    expect(publicApi).not.toHaveProperty("DefaultSemanticRetriever");
    expect(publicApi).not.toHaveProperty("parseMarkdown");
    expect(publicApi).not.toHaveProperty("collectRetrievalContext");

    const retrievalContextOptions: RetrievalContextOptions = {
      topK: 3,
      minConfidence: 0.70,
    };
    const answerStrategy: AnswerStrategy = "generate-first";
    const retrievalGatewayOptions: SmartAIGatewayOptions = {
      sources: [],
      retrievalContext: retrievalContextOptions,
      answerStrategy,
    };
    expect(retrievalGatewayOptions.retrievalContext).toEqual(retrievalContextOptions);
    expect(publicApi).not.toHaveProperty("registerContextSource");
    expect(Object.keys(publicApi).sort()).toEqual([
      "AzureOpenAIAdapter",
      "BrowserEmbeddingService",
      "FAQSource",
      "JsonSource",
      "MarkdownSource",
      "OllamaAdapter",
      "SmartAIGateway",
      "WebLLMAdapter",
    ]);
    expect(gateway).toBeInstanceOf(SmartAIGateway);
    expect(askResult.source).toBe("llm");
    expect(generatedMetadata).not.toHaveProperty("confidence");
    expect(metrics.totalQueries).toBe(0);
  });

  it("retrieves ranked context through the supported gateway API", async () => {
    const embeddingService: EmbeddingService = {
      async initialize(): Promise<void> {},
      async getEmbedding(): Promise<number[]> {
        return [1, 0];
      },
    };
    const faqSource = new FAQSource({
      entries: [{ question: "FAQ question", answer: "FAQ evidence" }],
      embeddingService,
    });
    const jsonSource = new JsonSource({
      records: [{ topic: "Billing", answer: "JSON evidence" }],
      searchableFields: ["topic"],
      answerField: "answer",
      embeddingService,
    });
    const gateway = new SmartAIGateway({ sources: [faqSource, jsonSource] });
    const context: RetrievalContext = await gateway.retrieveContext("query", 2);

    expect(context.matches.map((match) => match.sourceName)).toEqual([
      "FAQSource",
      "JsonSource",
    ]);
    expect(context.matches.map((match) => match.evidence)).toEqual([
      "FAQ evidence",
      "JSON evidence",
    ]);
    expect(context.diagnostics).toMatchObject({
      participatingSourceCount: 2,
      contributingSourceCount: 2,
      matchCount: 2,
    });
  });
});