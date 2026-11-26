import { describe, expect, it, vi } from "vitest";
import type { EmbeddingService } from "../embeddings/EmbeddingService.js";
import type { SourceDocument } from "../retrieval/RetrievalContracts.js";
import { DefaultSemanticRetriever } from "../retrieval/SemanticRetriever.js";

function createEmbeddingService(
  vectors: Record<string, number[]>,
): EmbeddingService & { getEmbedding: ReturnType<typeof vi.fn> } {
  return {
    initialize: vi.fn(async () => {}),
    getEmbedding: vi.fn(async (text: string) => {
      if (!(text in vectors)) {
        throw new Error(`No test embedding configured for: ${text}`);
      }
      return vectors[text]!;
    }),
  };
}

const documents: readonly SourceDocument<{ answer: string }, { reference: string }>[] = [
  {
    id: "first",
    text: "First",
    payload: { answer: "First answer" },
    metadata: { reference: "one" },
  },
  {
    id: "second",
    text: "Second",
    payload: { answer: "Second answer" },
    metadata: { reference: "two" },
  },
];

describe("DefaultSemanticRetriever", () => {
  it("shares concurrent initialization and embeds each document once", async () => {
    let resolveSecond!: () => void;
    const embeddingService = createEmbeddingService({ First: [1, 0], Second: [0, 1], Query: [1, 0] });
    const retriever = new DefaultSemanticRetriever(embeddingService);

    await Promise.all([
      retriever.initialize(documents),
      retriever.initialize(documents),
      retriever.initialize(documents),
    ]);

    expect(embeddingService.getEmbedding).toHaveBeenCalledTimes(2);
  });

  it("returns no result for an empty index", async () => {
    const embeddingService = createEmbeddingService({});
    const retriever = new DefaultSemanticRetriever(embeddingService);

    await retriever.initialize([]);

    await expect(retriever.search("query")).resolves.toBeNull();
    await expect(retriever.searchMany("query", 5)).resolves.toEqual([]);
    expect(embeddingService.getEmbedding).not.toHaveBeenCalled();
  });

  it("automatically initializes for search after the adapter supplies documents", async () => {
    const embeddingService = createEmbeddingService({ First: [1, 0], Query: [1, 0] });
    const retriever = new DefaultSemanticRetriever<{ answer: string }>(embeddingService);

    await retriever.initialize([
      {
        id: "first",
        text: "First",
        payload: { answer: "Answer" },
        metadata: undefined,
      },
    ]);

    await expect(retriever.search("Query")).resolves.toMatchObject({
      score: 1,
      confidence: 1,
      rank: 1,
    });
  });

  it("clears failed initialization and allows retry", async () => {
    let shouldFail = true;
    const embeddingService = createEmbeddingService({ First: [1, 0], Second: [0, 1], Query: [1, 0] });
    vi.mocked(embeddingService.getEmbedding).mockImplementation(async (text: string) => {
      if (text === "First" && shouldFail) {
        throw new Error("temporary failure");
      }
      return ({ First: [1, 0], Second: [0, 1], Query: [1, 0] } as Record<string, number[]>)[text]!;
    });
    const retriever = new DefaultSemanticRetriever(embeddingService);

    await expect(retriever.initialize(documents)).rejects.toThrow("temporary failure");
    shouldFail = false;
    await expect(retriever.initialize(documents)).resolves.toBeUndefined();
    await expect(retriever.search("Query")).resolves.toBeTruthy();
  });

  it("does not install a partial index when one document is invalid", async () => {
    const embeddingService = createEmbeddingService({ First: [1, 0], Second: [NaN, 0] });
    const retriever = new DefaultSemanticRetriever(embeddingService);

    await expect(retriever.initialize(documents)).rejects.toBeInstanceOf(RangeError);
    await expect(retriever.searchMany("Query", 5)).rejects.toBeInstanceOf(RangeError);
  });

  it("returns deterministic top-k ranking with one-based ranks and ties by input order", async () => {
    const embeddingService = createEmbeddingService({ First: [1, 0], Second: [1, 0], Query: [1, 0] });
    const retriever = new DefaultSemanticRetriever<{ answer: string }, { reference: string }>(embeddingService);

    await retriever.initialize(documents);
    const results = await retriever.searchMany("Query", 5);

    expect(results.map((result) => result.document.id)).toEqual(["first", "second"]);
    expect(results.map((result) => result.rank)).toEqual([1, 2]);
    expect(results.map((result) => result.score)).toEqual([1, 1]);
    expect(results.map((result) => result.confidence)).toEqual([1, 1]);
  });

  it("returns all documents when limit exceeds collection size", async () => {
    const embeddingService = createEmbeddingService({ First: [1, 0], Second: [0, 1], Query: [1, 0] });
    const retriever = new DefaultSemanticRetriever(embeddingService);

    await retriever.initialize(documents);

    await expect(retriever.searchMany("Query", 100)).resolves.toHaveLength(2);
  });

  it("returns an empty top-k result without initialization or query embedding for limit zero", async () => {
    const embeddingService = createEmbeddingService({});
    const retriever = new DefaultSemanticRetriever(embeddingService);

    await expect(retriever.searchMany("Query", 0)).resolves.toEqual([]);
    expect(embeddingService.getEmbedding).not.toHaveBeenCalled();
  });

  it.each([-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    "rejects invalid limit %s before embedding",
    async (limit) => {
      const embeddingService = createEmbeddingService({});
      const retriever = new DefaultSemanticRetriever(embeddingService);

      await expect(retriever.searchMany("Query", limit)).rejects.toBeInstanceOf(RangeError);
      expect(embeddingService.getEmbedding).not.toHaveBeenCalled();
    },
  );

  it("rejects non-finite query and document embeddings", async () => {
    const embeddingService = createEmbeddingService({
      First: [Number.POSITIVE_INFINITY, 0],
      Query: [Number.NaN, 0],
    });
    const retriever = new DefaultSemanticRetriever(embeddingService);

    await expect(retriever.initialize([
      { id: "first", text: "First", payload: undefined, metadata: undefined },
    ])).rejects.toBeInstanceOf(RangeError);

    const validDocumentEmbedding = createEmbeddingService({ First: [1, 0], Query: [Number.NaN, 0] });
    const validRetriever = new DefaultSemanticRetriever(validDocumentEmbedding);
    await validRetriever.initialize([
      { id: "first", text: "First", payload: undefined, metadata: undefined },
    ]);
    await expect(validRetriever.search("Query")).rejects.toBeInstanceOf(RangeError);
  });

  it("rejects dimension mismatch", async () => {
    const embeddingService = createEmbeddingService({
      First: [1, 0],
      Second: [1, 0, 0],
    });
    const retriever = new DefaultSemanticRetriever(embeddingService);

    await expect(retriever.initialize(documents)).rejects.toBeInstanceOf(RangeError);
  });

  it("accepts zero vectors and reports cosine score 0 with confidence 0.5", async () => {
    const embeddingService = createEmbeddingService({ First: [0, 0], Query: [0, 0] });
    const retriever = new DefaultSemanticRetriever(embeddingService);

    await retriever.initialize([
      { id: "first", text: "First", payload: { answer: "Answer" }, metadata: undefined },
    ]);

    await expect(retriever.search("Query")).resolves.toMatchObject({
      score: 0,
      confidence: 0.5,
      rank: 1,
    });
  });

  it("rejects a query vector that differs in dimension", async () => {
    const embeddingService = createEmbeddingService({ First: [1, 0], Query: [1, 0, 0] });
    const retriever = new DefaultSemanticRetriever(embeddingService);

    await retriever.initialize([
      { id: "first", text: "First", payload: undefined, metadata: undefined },
    ]);

    await expect(retriever.search("Query")).rejects.toBeInstanceOf(RangeError);
  });
});
