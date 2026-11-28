import { afterEach, describe, expect, it, vi } from "vitest";
import type { KnowledgeResult } from "../models/KnowledgeResult.js";
import { SmartAIGateway } from "../core/SmartAIGateway.js";
import { FAQSource } from "../sources/FAQSource.js";
import { JsonSource } from "../sources/JsonSource.js";
import { MarkdownSource } from "../sources/MarkdownSource.js";
import type { KnowledgeSource } from "../sources/KnowledgeSource.js";

class FakeKnowledgeSource implements KnowledgeSource {
  initializeCalls = 0;

  constructor(
    private readonly sourceName: string,
    private readonly result: KnowledgeResult | null,
  ) {}

  async initialize(): Promise<void> {
    this.initializeCalls += 1;
  }

  async search(_query: string): Promise<KnowledgeResult | null> {
    return this.result;
  }

  getName(): string {
    return this.sourceName;
  }
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("SmartAIGateway.ask", () => {
  it("returns the best above-threshold result as local", async () => {
    const gateway = new SmartAIGateway({
      sources: [new FakeKnowledgeSource("faq-high", {
        answer: "Reset through account settings.",
        confidence: 0.9,
      })],
    });

    await expect(gateway.ask("reset password")).resolves.toMatchObject({
      answer: "Reset through account settings.",
      source: "local",
      confidence: 0.9,
      matchedSource: "faq-high",
      reason: "Matched local source",
    });
  });

  it("treats confidence equal to threshold as local", async () => {
    const gateway = new SmartAIGateway({
      threshold: 0.85,
      sources: [new FakeKnowledgeSource("faq", { answer: "Answer", confidence: 0.85 })],
    });

    await expect(gateway.ask("question")).resolves.toMatchObject({
      answer: "Answer",
      source: "local",
      confidence: 0.85,
      matchedSource: "faq",
    });
  });

  it("returns an escalation decision when confidence is below threshold", async () => {
    const gateway = new SmartAIGateway({
      threshold: 0.85,
      sources: [new FakeKnowledgeSource("faq", { answer: "Weak answer", confidence: 0.84 })],
    });

    const result = await gateway.ask("question");

    expect(result).toEqual({
      answer: "",
      source: "llm",
      confidence: 0.84,
      reason: "Best result below threshold",
      processingTimeMs: expect.any(Number),
    });
    expect(result).not.toHaveProperty("matchedSource");
  });

  it("returns the no-local-answer escalation when sources return null", async () => {
    const gateway = new SmartAIGateway({
      sources: [new FakeKnowledgeSource("empty", null)],
    });

    const result = await gateway.ask("unknown question");

    expect(result).toEqual({
      answer: "",
      source: "llm",
      confidence: 0,
      reason: "No local answer found",
      processingTimeMs: expect.any(Number),
    });
    expect(result).not.toHaveProperty("matchedSource");
  });

  it("returns the source name with local answers and populates processing time", async () => {
    const gateway = new SmartAIGateway({
      sources: [new FakeKnowledgeSource("product-faq", { answer: "Answer", confidence: 1 })],
    });

    const result = await gateway.ask("question");

    expect(result.matchedSource).toBe("product-faq");
    expect(Number.isFinite(result.processingTimeMs)).toBe(true);
    expect(result.processingTimeMs).toBeGreaterThanOrEqual(0);
  });

  it("auto-initializes and initializes sources only once across asks", async () => {
    const source = new FakeKnowledgeSource("faq", { answer: "Answer", confidence: 1 });
    const gateway = new SmartAIGateway({ sources: [source] });

    await Promise.all([gateway.ask("first"), gateway.ask("second")]);

    expect(source.initializeCalls).toBe(1);
  });

  it("always uses one of the defined source values", async () => {
    const localGateway = new SmartAIGateway({
      sources: [new FakeKnowledgeSource("faq", { answer: "Answer", confidence: 1 })],
    });
    const escalationGateway = new SmartAIGateway({
      sources: [new FakeKnowledgeSource("empty", null)],
    });

    const results = await Promise.all([
      localGateway.ask("known"),
      escalationGateway.ask("unknown"),
    ]);

    expect(results.map(({ source }) => source)).toEqual(["local", "llm"]);
  });

  it("does not make network or provider calls for escalation", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const gateway = new SmartAIGateway({
      sources: [new FakeKnowledgeSource("empty", null)],
    });

    const result = await gateway.ask("unknown");

    expect(result.source).toBe("llm");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("propagates unexpected router errors", async () => {
    const gateway = new SmartAIGateway({
      sources: [new FakeKnowledgeSource("faq", { answer: "Answer", confidence: 1 })],
    });
    const error = new Error("router failure");
    vi.spyOn(globalThis.performance, "now")
      .mockReturnValueOnce(1)
      .mockReturnValueOnce(2);
    const router = (gateway as unknown as { router: { search: () => Promise<never> } }).router;
    vi.spyOn(router, "search").mockRejectedValue(error);

    await expect(gateway.ask("question")).rejects.toBe(error);
  });
});

describe("SmartAIGateway with JsonSource", () => {
  it("routes the best JSON result at the threshold and escalates below it", async () => {
    const vectors: Record<string, number[]> = {
      "title: Billing": [1, 0],
      "FAQ question": [-1, 0],
      exact: [1, 0],
      low: [0, 1],
    };
    const embeddingService = {
      initialize: vi.fn(async () => {}),
      getEmbedding: vi.fn(async (text: string) => vectors[text]!),
    };
    const json = new JsonSource({
      records: [{ title: "Billing", answer: "Billing answer", secret: "private" }],
      searchableFields: ["title"],
      answerField: "answer",
      embeddingService,
      retainRecord: true,
    });
    const faq = new FAQSource({ entries: [{ question: "FAQ question", answer: "FAQ answer" }], embeddingService });
    const gateway = new SmartAIGateway({ sources: [faq, json], threshold: 1, estimatedLlmCostPerCall: 0.02 });

    expect(await gateway.ask("exact")).toEqual({
      answer: "Billing answer",
      source: "local",
      confidence: 1,
      matchedSource: "JsonSource",
      reason: "Matched local source",
      processingTimeMs: expect.any(Number),
    });
    expect(await gateway.ask("low")).toEqual({
      answer: "",
      source: "llm",
      confidence: 0.5,
      reason: "Best result below threshold",
      processingTimeMs: expect.any(Number),
    });
    expect(gateway.getMetrics()).toMatchObject({
      totalQueries: 2,
      localAnswers: 1,
      llmFallbacks: 1,
      estimatedLlmCallsAvoided: 1,
      estimatedCostAvoidance: 0.02,
    });
  });

  it("isolates JSON search failures and selects the available FAQ", async () => {
    const json = new JsonSource({
      records: [{ title: "Billing", answer: "Billing answer" }],
      searchableFields: ["title"],
      answerField: "answer",
      embeddingService: {
        initialize: vi.fn(async () => {}),
        getEmbedding: vi.fn(async (text: string) => {
          if (text === "query") throw new Error("query failure");
          return [1, 0];
        }),
      },
    });
    const faq = new FAQSource({
      entries: [{ question: "FAQ question", answer: "FAQ answer" }],
      embeddingService: { initialize: vi.fn(async () => {}), getEmbedding: vi.fn(async () => [1, 0]) },
    });
    const gateway = new SmartAIGateway({ sources: [json, faq] });
    await expect(gateway.ask("query")).resolves.toMatchObject({
      answer: "FAQ answer", source: "local", confidence: 1, matchedSource: "FAQSource",
    });
    expect(gateway.getMetrics()).toMatchObject({ totalQueries: 1, localAnswers: 1, llmFallbacks: 0 });
  });

  it("propagates JSON initialization failures before routing", async () => {
    const failure = new Error("document embedding failed");
    const json = new JsonSource({
      records: [{ title: "Billing", answer: "Billing answer" }],
      searchableFields: ["title"],
      answerField: "answer",
      embeddingService: { initialize: vi.fn(async () => {}), getEmbedding: vi.fn(async () => { throw failure; }) },
    });
    const faq = new FAQSource({
      entries: [{ question: "FAQ question", answer: "FAQ answer" }],
      embeddingService: { initialize: vi.fn(async () => {}), getEmbedding: vi.fn(async () => [1, 0]) },
    });
    const gateway = new SmartAIGateway({ sources: [json, faq] });
    await expect(gateway.ask("query")).rejects.toBe(failure);
    expect(gateway.getMetrics().totalQueries).toBe(0);
  });
});

describe("SmartAIGateway with MarkdownSource", () => {
  it("selects the highest-confidence answer alongside FAQSource", async () => {
    const vectors: Record<string, number[]> = {
      "Guide\nMarkdown answer": [0, 1],
      "FAQ question": [1, 0],
      exact: [1, 0],
    };
    const embeddingService = {
      initialize: vi.fn(async () => {}),
      getEmbedding: vi.fn(async (text: string) => vectors[text]!),
    };
    const markdown = new MarkdownSource({
      documents: [{ content: "# Guide\n\nMarkdown answer" }],
      embeddingService,
    });
    const faq = new FAQSource({
      entries: [{ question: "FAQ question", answer: "FAQ answer" }],
      embeddingService,
    });
    const gateway = new SmartAIGateway({ sources: [markdown, faq], threshold: 1 });

    await expect(gateway.ask("exact")).resolves.toEqual({
      answer: "FAQ answer",
      source: "local",
      confidence: 1,
      matchedSource: "FAQSource",
      reason: "Matched local source",
      processingTimeMs: expect.any(Number),
    });
  });

  it("preserves threshold, escalation, response, and metrics behavior alongside JsonSource", async () => {
    const markdown = new MarkdownSource({
      documents: [{ content: "# Guide\n\nDeploy locally" }],
      embeddingService: {
        initialize: vi.fn(async () => {}),
        getEmbedding: vi.fn(async (text: string) => text === "weak" ? [0, 1] : [1, 0]),
      },
    });
    const json = new JsonSource({
      records: [{ title: "Other", answer: "JSON answer" }],
      searchableFields: ["title"],
      answerField: "answer",
      embeddingService: {
        initialize: vi.fn(async () => {}),
        getEmbedding: vi.fn(async (text: string) => {
          if (text === "title: Other") return [-1, 0];
          return text === "weak" ? [0, 1] : [1, 0];
        }),
      },
    });
    const gateway = new SmartAIGateway({
      sources: [markdown, json],
      threshold: 1,
      estimatedLlmCostPerCall: 0.02,
    });

    await expect(gateway.ask("exact")).resolves.toMatchObject({
      answer: "# Guide\n\nDeploy locally",
      source: "local",
      confidence: 1,
      matchedSource: "MarkdownSource",
      reason: "Matched local source",
    });
    const escalation = await gateway.ask("weak");
    expect(escalation).toEqual({
      answer: "",
      source: "llm",
      confidence: 0.5,
      reason: "Best result below threshold",
      processingTimeMs: expect.any(Number),
    });
    expect(escalation).not.toHaveProperty("matchedSource");
    expect(gateway.getMetrics()).toMatchObject({
      totalQueries: 2,
      localAnswers: 1,
      llmFallbacks: 1,
      estimatedLlmCallsAvoided: 1,
      estimatedCostAvoidance: 0.02,
    });
  });

  it("isolates Markdown search failures and selects the available FAQ", async () => {
    const markdown = new MarkdownSource({
      documents: [{ content: "# Guide\n\nMarkdown answer" }],
      embeddingService: {
        initialize: vi.fn(async () => {}),
        getEmbedding: vi.fn(async (text: string) => {
          if (text === "query") throw new Error("Markdown query failure");
          return [1, 0];
        }),
      },
    });
    const faq = new FAQSource({
      entries: [{ question: "FAQ question", answer: "FAQ answer" }],
      embeddingService: {
        initialize: vi.fn(async () => {}),
        getEmbedding: vi.fn(async () => [1, 0]),
      },
    });
    const gateway = new SmartAIGateway({ sources: [markdown, faq] });

    await expect(gateway.ask("query")).resolves.toMatchObject({
      answer: "FAQ answer",
      source: "local",
      confidence: 1,
      matchedSource: "FAQSource",
    });
    expect(gateway.getMetrics()).toMatchObject({
      totalQueries: 1,
      localAnswers: 1,
      llmFallbacks: 0,
    });
  });
});