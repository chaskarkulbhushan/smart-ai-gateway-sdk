import { describe, expect, it } from "vitest";
import type { ContextMatch, RetrievalContext } from "../retrieval/RetrievalContextTypes.js";
import { packageRetrievalContext } from "../providers/packageRetrievalContext.js";

function createMatch(overrides: Partial<ContextMatch> = {}): ContextMatch {
  return {
    evidence: "Evidence",
    sourceName: "FAQSource",
    sourceIndex: 0,
    sourceMetadata: { internal: "not forwarded" },
    documentId: "faq-1",
    chunkId: undefined,
    retrievalDocumentId: "faq-1",
    documentMetadata: { private: "not forwarded" },
    sourceRank: 1,
    contextRank: 1,
    score: 0.8,
    confidence: 0.9,
    ...overrides,
  };
}

function createContext(matches: readonly ContextMatch[]): RetrievalContext {
  return {
    query: "query",
    matches,
    diagnostics: {
      participatingSourceCount: 1,
      successfulSourceCount: 1,
      failedSourceCount: 0,
      contributingSourceCount: 1,
      matchCount: matches.length,
      evidenceCharacterCount: 0,
      sourceCoverage: 1,
      failures: [],
    },
  };
}

describe("packageRetrievalContext", () => {
  it("orders detached evidence and keeps only provider-facing fields", () => {
    const later = createMatch({
      sourceName: "Markdown/Source",
      retrievalDocumentId: "guide:chunk:2",
      contextRank: 2,
      documentId: "guide",
      chunkId: "guide:chunk:2",
      evidence: "Later evidence",
    });
    const first = createMatch({ contextRank: 1, evidence: "First evidence" });
    const originalMatches = [later, first];
    const context = createContext(originalMatches);
    const request = packageRetrievalContext(context, {
      mode: "hybrid",
      timeoutMs: 2000,
      maxTokens: 256,
    });

    expect(request.evidence.map(({ evidence }) => evidence)).toEqual([
      "First evidence",
      "Later evidence",
    ]);
    expect(request.evidence[1]).toEqual({
      reference: "Markdown%2FSource:guide%3Achunk%3A2",
      evidence: "Later evidence",
      sourceName: "Markdown/Source",
      documentId: "guide",
      chunkId: "guide:chunk:2",
      sourceRank: 1,
      contextRank: 2,
      score: 0.8,
      confidence: 0.9,
    });
    expect(request.evidence[0]).not.toHaveProperty("sourceMetadata");
    expect(request.evidence[0]).not.toHaveProperty("documentMetadata");
    expect(request).not.toHaveProperty("diagnostics");
    expect(context.matches).toBe(originalMatches);
    expect(context.matches[0]).toBe(later);
  });

  it("freezes the provider request and its nested values", () => {
    const request = packageRetrievalContext(createContext([createMatch()]), {
      mode: "local-ai",
      timeoutMs: 1000,
    });

    expect(Object.isFrozen(request)).toBe(true);
    expect(Object.isFrozen(request.execution)).toBe(true);
    expect(Object.isFrozen(request.evidence)).toBe(true);
    expect(Object.isFrozen(request.evidence[0])).toBe(true);
  });
});