import { describe, expect, it, vi } from "vitest";
import { resolveContextSources } from "../retrieval/ContextSourceRegistry.js";
import { FAQSource } from "../sources/FAQSource.js";

describe("FAQ context adapter", () => {
  it("maps existing top-k retrieval results without changing their measures", async () => {
    const vectors: Record<string, number[]> = {
      "Question one": [1, 0],
      "Question two": [0, 1],
      query: [0.8, 0.6],
    };
    const source = new FAQSource({
      entries: [
        { question: "Question one", answer: "Answer one" },
        { question: "Question two", answer: "Answer two" },
      ],
      embeddingService: {
        initialize: vi.fn(async () => {}),
        getEmbedding: vi.fn(async (text: string) => vectors[text]!),
      },
    });
    const adapter = resolveContextSources([source])[0]!.adapter;

    await adapter.initialize();
    const matches = await adapter.searchMany("query", 2);

    expect(matches.map((match) => match.evidence)).toEqual(["Answer one", "Answer two"]);
    expect(matches.map((match) => ({
      documentId: match.documentId,
      chunkId: match.chunkId,
      retrievalDocumentId: match.retrievalDocumentId,
      documentMetadata: match.documentMetadata,
      sourceRank: match.sourceRank,
    }))).toEqual([
      {
        documentId: "faq:0",
        chunkId: undefined,
        retrievalDocumentId: "faq:0",
        documentMetadata: {},
        sourceRank: 1,
      },
      {
        documentId: "faq:1",
        chunkId: undefined,
        retrievalDocumentId: "faq:1",
        documentMetadata: {},
        sourceRank: 2,
      },
    ]);
    expect(matches[0]!.score).toBeCloseTo(0.8);
    expect(matches[0]!.confidence).toBeCloseTo(0.9);
    expect(matches[1]!.score).toBeCloseTo(0.6);
    expect(matches[1]!.confidence).toBeCloseTo(0.8);
    expect(Object.isFrozen(matches)).toBe(true);
    expect(Object.isFrozen(matches[0])).toBe(true);
  });
});