import { describe, expect, it, vi } from "vitest";
import { collectRetrievalContext } from "../retrieval/RetrievalContextCollector.js";
import { FAQSource } from "../sources/FAQSource.js";
import { JsonSource } from "../sources/JsonSource.js";
import { MarkdownSource } from "../sources/MarkdownSource.js";

describe("multi-source retrieval context", () => {
  it("aggregates FAQ, JSON, and Markdown evidence with deterministic provenance", async () => {
    const vectors: Record<string, number[]> = {
      "FAQ one high": [1, 0],
      "FAQ one low": [0, 1],
      "FAQ two tie": [1, 0],
      "title: Billing": [0.8, 0.6],
      "Guide\nMarkdown body": [0.6, 0.8],
      query: [1, 0],
    };
    const embeddingService = {
      initialize: vi.fn(async () => {}),
      getEmbedding: vi.fn(async (text: string) => vectors[text]!),
    };
    const firstFaq = new FAQSource({
      entries: [
        { question: "FAQ one high", answer: "FAQ evidence one" },
        { question: "FAQ one low", answer: "FAQ evidence low" },
      ],
      embeddingService,
    });
    const secondFaq = new FAQSource({
      entries: [{ question: "FAQ two tie", answer: "FAQ evidence two" }],
      embeddingService,
    });
    const json = new JsonSource({
      records: [{ title: "Billing", answer: "JSON evidence" }],
      searchableFields: ["title"],
      answerField: "answer",
      embeddingService,
    });
    const markdown = new MarkdownSource({
      documents: [{
        id: "guide",
        reference: "guide.md",
        metadata: { team: "platform" },
        content: "# Guide\n\nMarkdown body",
      }],
      embeddingService,
    });

    const context = await collectRetrievalContext(
      [firstFaq, secondFaq, json, markdown],
      "query",
      10,
    );

    expect(context.matches.map((match) => ({
      evidence: match.evidence,
      sourceName: match.sourceName,
      sourceIndex: match.sourceIndex,
      documentId: match.documentId,
      chunkId: match.chunkId,
      sourceRank: match.sourceRank,
      contextRank: match.contextRank,
      confidence: match.confidence,
    }))).toEqual([
      {
        evidence: "FAQ evidence one",
        sourceName: "FAQSource",
        sourceIndex: 0,
        documentId: "faq:0",
        chunkId: undefined,
        sourceRank: 1,
        contextRank: 1,
        confidence: 1,
      },
      {
        evidence: "FAQ evidence two",
        sourceName: "FAQSource",
        sourceIndex: 1,
        documentId: "faq:0",
        chunkId: undefined,
        sourceRank: 1,
        contextRank: 2,
        confidence: 1,
      },
      {
        evidence: "JSON evidence",
        sourceName: "JsonSource",
        sourceIndex: 2,
        documentId: "json:0",
        chunkId: undefined,
        sourceRank: 1,
        contextRank: 3,
        confidence: 0.9,
      },
      {
        evidence: "# Guide\n\nMarkdown body",
        sourceName: "MarkdownSource",
        sourceIndex: 3,
        documentId: "guide",
        chunkId: "markdown:provided:guide:chunk:0",
        sourceRank: 1,
        contextRank: 4,
        confidence: 0.8,
      },
      {
        evidence: "FAQ evidence low",
        sourceName: "FAQSource",
        sourceIndex: 0,
        documentId: "faq:1",
        chunkId: undefined,
        sourceRank: 2,
        contextRank: 5,
        confidence: 0.5,
      },
    ]);
    expect(context.matches.find((match) => match.sourceName === "JsonSource")?.documentMetadata)
      .toEqual({ recordIndex: 0 });
    expect(context.matches.find((match) => match.sourceName === "MarkdownSource")?.documentMetadata)
      .toEqual({
        documentId: "guide",
        reference: "guide.md",
        metadata: { team: "platform" },
        headingPath: ["Guide"],
        headingDepth: 1,
        chunkIndex: 0,
      });
  });

  it("rejects context collection when a source fails initialization", async () => {
    const failure = new Error("document embedding failed");
    const failedEmbedding = vi.fn(async () => { throw failure; });
    const queryEmbedding = vi.fn(async () => [1, 0]);
    const faq = new FAQSource({
      entries: [{ question: "FAQ question", answer: "FAQ answer" }],
      embeddingService: { initialize: vi.fn(async () => {}), getEmbedding: failedEmbedding },
    });
    const markdown = new MarkdownSource({
      documents: [{ content: "# Guide\n\nMarkdown answer" }],
      embeddingService: { initialize: vi.fn(async () => {}), getEmbedding: queryEmbedding },
    });

    await expect(collectRetrievalContext([faq, markdown], "query", 2)).rejects.toBe(failure);
    expect(failedEmbedding).toHaveBeenCalledWith("FAQ question");
    expect(queryEmbedding).toHaveBeenCalledWith("Guide\nMarkdown answer");
    expect(queryEmbedding).not.toHaveBeenCalledWith("query");
  });

  it("returns successful source evidence and value-free diagnostics for a failed search", async () => {
    const faq = new FAQSource({
      entries: [{ question: "FAQ question", answer: "FAQ evidence" }],
      embeddingService: {
        initialize: vi.fn(async () => {}),
        getEmbedding: vi.fn(async () => [1, 0]),
      },
    });
    const json = new JsonSource({
      records: [{ title: "Billing", answer: "JSON evidence", secret: "sensitive record" }],
      searchableFields: ["title"],
      answerField: "answer",
      retainRecord: true,
      embeddingService: {
        initialize: vi.fn(async () => {}),
        getEmbedding: vi.fn(async () => [1, 0]),
      },
    });
    const markdown = new MarkdownSource({
      documents: [{ content: "# Guide\n\nMarkdown answer" }],
      embeddingService: {
        initialize: vi.fn(async () => {}),
        getEmbedding: vi.fn(async (text: string) => {
          if (text === "secret query") throw new Error("query failure with sensitive detail");
          return [1, 0];
        }),
      },
    });

    const context = await collectRetrievalContext([faq, json, markdown], "secret query", 5);

    expect(context.matches.map((match) => match.evidence)).toEqual([
      "FAQ evidence",
      "JSON evidence",
    ]);
    expect(context.diagnostics).toMatchObject({
      participatingSourceCount: 3,
      successfulSourceCount: 2,
      failedSourceCount: 1,
      contributingSourceCount: 2,
      matchCount: 2,
      sourceCoverage: 2 / 3,
      failures: [{ sourceName: "MarkdownSource", sourceIndex: 2, code: "search_failed" }],
    });
    expect(JSON.stringify(context.diagnostics)).not.toContain("query failure");
    expect(JSON.stringify(context.diagnostics)).not.toContain("sensitive record");
    expect(JSON.stringify(context.diagnostics)).not.toContain("secret query");
  });
});