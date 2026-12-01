import { describe, expect, it } from "vitest";
import type {
  ContextDiagnostics,
  ContextMatch,
  ContextSourceAdapter,
  ContextSourceFailure,
  RetrievalContext,
} from "../retrieval/RetrievalContextTypes.js";

const failure: ContextSourceFailure = {
  sourceName: "FAQSource",
  sourceIndex: 0,
  code: "search_failed",
};

const match: ContextMatch = {
  evidence: "An answer",
  sourceName: "MarkdownSource",
  sourceIndex: 1,
  sourceMetadata: {},
  documentId: "handbook",
  chunkId: "handbook:chunk:2",
  retrievalDocumentId: "markdown:handbook:chunk:2",
  documentMetadata: { reference: "handbook.md", headingPath: ["Setup"] },
  sourceRank: 2,
  contextRank: 1,
  score: 0.8,
  confidence: 0.9,
};

const diagnostics: ContextDiagnostics = {
  participatingSourceCount: 2,
  successfulSourceCount: 1,
  failedSourceCount: 1,
  contributingSourceCount: 1,
  matchCount: 1,
  evidenceCharacterCount: 9,
  sourceCoverage: 0.5,
  failures: [failure],
};

const context: RetrievalContext = { query: "setup", matches: [match], diagnostics };

const adapter: ContextSourceAdapter = {
  sourceName: "FAQSource",
  sourceMetadata: {},
  async initialize() {},
  async searchMany() {
    return [{
      evidence: "An answer",
      documentId: "faq:0",
      chunkId: undefined,
      retrievalDocumentId: "faq:0",
      documentMetadata: {},
      sourceRank: 1,
      score: 1,
      confidence: 1,
    }];
  },
};

describe("internal retrieval context contracts", () => {
  it("represents evidence, provenance, ranking, diagnostics, and source adapters", async () => {
    expect(context.matches[0]).toMatchObject({
      sourceName: "MarkdownSource",
      sourceIndex: 1,
      documentId: "handbook",
      chunkId: "handbook:chunk:2",
      retrievalDocumentId: "markdown:handbook:chunk:2",
      sourceRank: 2,
      contextRank: 1,
      score: 0.8,
      confidence: 0.9,
    });
    expect(context.diagnostics.failures).toEqual([failure]);
    await expect(adapter.searchMany("question", 1)).resolves.toHaveLength(1);
  });
});