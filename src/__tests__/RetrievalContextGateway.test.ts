import { describe, expect, it, vi } from "vitest";
import { SmartAIGateway } from "../core/SmartAIGateway.js";
import { collectRetrievalContext } from "../retrieval/RetrievalContextCollector.js";
import { FAQSource } from "../sources/FAQSource.js";
import { JsonSource } from "../sources/JsonSource.js";
import { MarkdownSource } from "../sources/MarkdownSource.js";

describe("retrieval context gateway compatibility", () => {
  it("keeps ask's single-winner response and metrics unchanged", async () => {
    const vectors: Record<string, number[]> = {
      "FAQ question": [0, 1],
      "title: Billing": [1, 0],
      "Guide\nMarkdown evidence": [0.8, 0.6],
      query: [1, 0],
    };
    const embeddingService = {
      initialize: vi.fn(async () => {}),
      getEmbedding: vi.fn(async (text: string) => vectors[text]!),
    };
    const faq = new FAQSource({
      entries: [{ question: "FAQ question", answer: "FAQ answer" }],
      embeddingService,
    });
    const json = new JsonSource({
      records: [{ title: "Billing", answer: "JSON answer" }],
      searchableFields: ["title"],
      answerField: "answer",
      embeddingService,
    });
    const markdown = new MarkdownSource({
      documents: [{ content: "# Guide\n\nMarkdown evidence" }],
      embeddingService,
    });
    const gateway = new SmartAIGateway({
      sources: [faq, json, markdown],
      threshold: 1,
      estimatedLlmCostPerCall: 0.01,
    });

    const context = await collectRetrievalContext([faq, json, markdown], "query", 3);
    expect(context.matches.map((match) => match.sourceName)).toEqual([
      "JsonSource",
      "MarkdownSource",
      "FAQSource",
    ]);
    expect(context.matches).toHaveLength(3);

    const result = await gateway.ask("query");
    expect(result).toEqual({
      answer: "JSON answer",
      source: "local",
      confidence: 1,
      matchedSource: "JsonSource",
      reason: "Matched local source",
      processingTimeMs: expect.any(Number),
    });
    expect(Object.keys(result).sort()).toEqual([
      "answer",
      "confidence",
      "matchedSource",
      "processingTimeMs",
      "reason",
      "source",
    ]);
    expect(gateway.getMetrics()).toMatchObject({
      totalQueries: 1,
      localAnswers: 1,
      llmFallbacks: 0,
      estimatedLlmCallsAvoided: 1,
      estimatedCostAvoidance: 0.01,
    });
  });
});