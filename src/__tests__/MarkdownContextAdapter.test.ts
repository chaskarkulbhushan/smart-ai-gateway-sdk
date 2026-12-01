import { describe, expect, it, vi } from "vitest";
import { resolveContextSources } from "../retrieval/ContextSourceRegistry.js";
import { MarkdownSource } from "../sources/MarkdownSource.js";

describe("MarkdownSource context adapter", () => {
  it("maps preserved answers and complete document/chunk provenance", async () => {
    const vectors: Record<string, number[]> = {
      "Guide\nFirst body": [1, 0],
      "Guide\nDetails\nSecond body": [0, 1],
      query: [0.8, 0.6],
    };
    const source = new MarkdownSource({
      documents: [{
        id: "guide",
        reference: "docs/guide.md",
        metadata: { team: "platform" },
        content: "# Guide\n\nFirst body\n\n## Details\n\nSecond body",
      }],
      embeddingService: {
        initialize: vi.fn(async () => {}),
        getEmbedding: vi.fn(async (text: string) => vectors[text]!),
      },
    });
    const adapter = resolveContextSources([source])[0]!.adapter;

    await adapter.initialize();
    const matches = await adapter.searchMany("query", 2);

    expect(matches.map((match) => match.evidence)).toEqual([
      "# Guide\n\nFirst body",
      "## Details\n\nSecond body",
    ]);
    expect(matches.map((match) => ({
      documentId: match.documentId,
      chunkId: match.chunkId,
      retrievalDocumentId: match.retrievalDocumentId,
      documentMetadata: match.documentMetadata,
      sourceRank: match.sourceRank,
    }))).toEqual([
      {
        documentId: "guide",
        chunkId: "markdown:provided:guide:chunk:0",
        retrievalDocumentId: "markdown:provided:guide:chunk:0",
        documentMetadata: {
          documentId: "guide",
          reference: "docs/guide.md",
          metadata: { team: "platform" },
          headingPath: ["Guide"],
          headingDepth: 1,
          chunkIndex: 0,
        },
        sourceRank: 1,
      },
      {
        documentId: "guide",
        chunkId: "markdown:provided:guide:chunk:1",
        retrievalDocumentId: "markdown:provided:guide:chunk:1",
        documentMetadata: {
          documentId: "guide",
          reference: "docs/guide.md",
          metadata: { team: "platform" },
          headingPath: ["Guide", "Details"],
          headingDepth: 2,
          chunkIndex: 1,
        },
        sourceRank: 2,
      },
    ]);
    expect(matches[0]!.score).toBeCloseTo(0.8);
    expect(matches[0]!.confidence).toBeCloseTo(0.9);
  });
});