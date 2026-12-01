import { describe, expect, it, vi } from "vitest";
import { resolveContextSources } from "../retrieval/ContextSourceRegistry.js";
import { JsonSource } from "../sources/JsonSource.js";

describe("JsonSource context adapter", () => {
  it("maps answer and record metadata without exposing a retained full record", async () => {
    const source = new JsonSource({
      records: [{ title: "Billing", answer: "Billing answer", secret: "private" }],
      searchableFields: ["title"],
      answerField: "answer",
      retainRecord: true,
      embeddingService: {
        initialize: vi.fn(async () => {}),
        getEmbedding: vi.fn(async () => [1, 0]),
      },
    });
    const adapter = resolveContextSources([source])[0]!.adapter;

    await adapter.initialize();
    const matches = await adapter.searchMany("query", 2);

    expect(matches).toEqual([
      {
        evidence: "Billing answer",
        documentId: "json:0",
        chunkId: undefined,
        retrievalDocumentId: "json:0",
        documentMetadata: { recordIndex: 0 },
        sourceRank: 1,
        score: 1,
        confidence: 1,
      },
    ]);
    expect(JSON.stringify(matches)).not.toContain("private");
  });
});