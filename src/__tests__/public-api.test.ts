import { describe, expect, it } from "vitest";
import {
  BrowserEmbeddingService,
  FAQSource,
  JsonSource,
  MarkdownSource,
  SmartAIGateway,
} from "../index.js";
import * as publicApi from "../index.js";
import type {
  AskResult,
  EmbeddingService,
  FAQEntry,
  GatewayMetrics,
  JsonRecord,
  JsonSourceDiagnostic,
  JsonSourceOptions,
  JsonValue,
  KnowledgeResult,
  KnowledgeSource,
  MarkdownDocument,
  MarkdownSourceOptions,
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
    const askResult: AskResult = {
      answer: "",
      source: "llm",
      confidence: 0,
      reason: "No local answer found",
      processingTimeMs: 0,
    };
    const metrics: GatewayMetrics = gateway.getMetrics();

    expect(browserEmbeddingService).toBeInstanceOf(BrowserEmbeddingService);
    expect(faqSource).toBeInstanceOf(FAQSource);
    expect(jsonSource.getName()).toBe("JsonSource");
    expect(markdownSource).toBeInstanceOf(MarkdownSource);
    expect(markdownSource.getName()).toBe("MarkdownSource");
    expect(value).toHaveLength(2);
    expect(diagnostic.code).toBe("invalid_answer");
    expect(publicApi).not.toHaveProperty("DefaultSemanticRetriever");
    expect(publicApi).not.toHaveProperty("parseMarkdown");
    expect(publicApi).not.toHaveProperty("collectRetrievalContext");
    expect(publicApi).not.toHaveProperty("registerContextSource");
    expect(publicApi).not.toHaveProperty("RetrievalContext");
    expect(publicApi).not.toHaveProperty("ContextMatch");
    expect(publicApi).not.toHaveProperty("ContextDiagnostics");
    expect(Object.keys(publicApi).sort()).toEqual([
      "BrowserEmbeddingService",
      "FAQSource",
      "JsonSource",
      "MarkdownSource",
      "SmartAIGateway",
    ]);
    expect(gateway).toBeInstanceOf(SmartAIGateway);
    expect(askResult.source).toBe("llm");
    expect(metrics.totalQueries).toBe(0);
  });
});