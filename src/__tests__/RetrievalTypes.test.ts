import { describe, expect, it } from "vitest";
import type {
  ConfidenceTransform,
  IndexedDocument,
  RetrievalResult,
  SimilarityStrategy,
  SourceDocument,
} from "../retrieval/RetrievalTypes.js";

interface TestPayload {
  readonly answer: string;
}

type TestMetadata = Readonly<{ source: string }>;

describe("retrieval contracts", () => {
  it("preserves searchable text, payload, metadata, embedding, score, confidence, and rank", () => {
    const source: SourceDocument<TestPayload, TestMetadata> = {
      id: "doc-1",
      text: "Searchable text",
      payload: { answer: "Answer" },
      metadata: { source: "test" },
    };
    const indexed: IndexedDocument<TestPayload, TestMetadata> = {
      ...source,
      embedding: Object.freeze([1, 0]),
    };
    const result: RetrievalResult<TestPayload, TestMetadata> = {
      document: indexed,
      score: 1,
      confidence: 1,
      rank: 1,
    };
    const similarity: SimilarityStrategy = {
      compare: (left, right) => (left.length === right.length ? 1 : 0),
    };
    const confidence: ConfidenceTransform = (score) => (score + 1) / 2;

    expect(result.document.id).toBe("doc-1");
    expect(result.document.text).toBe("Searchable text");
    expect(result.document.payload.answer).toBe("Answer");
    expect(result.document.metadata.source).toBe("test");
    expect(result.document.embedding).toEqual([1, 0]);
    expect(result.score).toBe(1);
    expect(result.confidence).toBe(confidence(result.score));
    expect(result.rank).toBe(1);
    expect(similarity.compare([1], [1])).toBe(1);
  });
});
