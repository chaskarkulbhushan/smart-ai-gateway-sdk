import { describe, expect, it } from "vitest";
import type {
  ConfidenceTransform,
  IndexedDocument,
  RetrievalResult,
  SimilarityStrategy,
  SourceDocument,
} from "../retrieval/RetrievalContracts.js";

describe("retrieval contracts", () => {
  it("type-checks source, indexed, retrieval, similarity, and confidence contracts", () => {
    const source: SourceDocument<{ answer: string }, { reference: string }> = {
      id: "faq-1",
      text: "How do I reset my password?",
      payload: { answer: "Use the reset link." },
      metadata: { reference: "password-reset" },
    };

    const indexed: IndexedDocument<{ answer: string }, { reference: string }> = {
      ...source,
      embedding: [1, 0],
    };

    const similarity: SimilarityStrategy = {
      compare: (left, right) => left[0]! * right[0]!,
    };

    const confidenceTransform: ConfidenceTransform = (score) => (score + 1) / 2;

    const result: RetrievalResult<{ answer: string }, { reference: string }> = {
      document: indexed,
      score: similarity.compare(indexed.embedding, [1, 0]),
      confidence: confidenceTransform(1),
      rank: 1,
    };

    expect(result.document.payload.answer).toBe("Use the reset link.");
    expect(result.document.metadata.reference).toBe("password-reset");
    expect(result.score).toBe(1);
    expect(result.confidence).toBe(1);
    expect(result.rank).toBe(1);
  });
});
