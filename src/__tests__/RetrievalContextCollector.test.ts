import { describe, expect, it, vi } from "vitest";
import { collectRetrievalContext } from "../retrieval/RetrievalContextCollector.js";
import { registerContextSource } from "../retrieval/ContextSourceRegistry.js";
import type { ContextSourceAdapter } from "../retrieval/RetrievalContextTypes.js";
import type { KnowledgeSource } from "../sources/KnowledgeSource.js";

function createSource(name: string): KnowledgeSource {
  return {
    initialize: vi.fn(async () => {}),
    search: vi.fn(async () => null),
    getName: () => name,
  };
}

function createAdapter(
  searchMany: ContextSourceAdapter["searchMany"],
): ContextSourceAdapter {
  return {
    sourceName: "TestSource",
    sourceMetadata: {},
    initialize: vi.fn(async () => {}),
    searchMany,
  };
}

describe("retrieval context collection boundaries", () => {
  it("rejects invalid limits before resolving or initializing sources", async () => {
    const source = createSource("TestSource");
    const adapter = createAdapter(vi.fn(async () => []));
    registerContextSource(source, adapter);

    for (const limit of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      await expect(collectRetrievalContext([source], "query", limit)).rejects.toThrow(RangeError);
    }
    expect(adapter.initialize).not.toHaveBeenCalled();
    expect(adapter.searchMany).not.toHaveBeenCalled();
  });

  it("returns a zero-limit context without initializing or searching", async () => {
    const source = createSource("TestSource");
    const adapter = createAdapter(vi.fn(async () => []));
    registerContextSource(source, adapter);

    const context = await collectRetrievalContext([source], "query", 0);

    expect(context).toEqual({
      query: "query",
      matches: [],
      diagnostics: {
        candidateMatchCount: 0,
        retainedMatchCount: 0,
        filteredMatchCount: 0,
        participatingSourceCount: 0,
        successfulSourceCount: 0,
        failedSourceCount: 0,
        contributingSourceCount: 0,
        matchCount: 0,
        evidenceCharacterCount: 0,
        sourceCoverage: 0,
        failures: [],
      },
    });
    expect(adapter.initialize).not.toHaveBeenCalled();
    expect(adapter.searchMany).not.toHaveBeenCalled();
    expect(Object.isFrozen(context)).toBe(true);
  });

  it("filters inclusively and reassigns consecutive context ranks", async () => {
    const source = createSource("TestSource");
    registerContextSource(source, createAdapter(async () => [
      {
        evidence: "high",
        documentId: "doc-high",
        chunkId: "chunk-high",
        retrievalDocumentId: "retrieval-high",
        documentMetadata: { section: "one" },
        sourceRank: 1,
        score: 0.8,
        confidence: 0.9,
      },
      {
        evidence: "low",
        documentId: "doc-low",
        chunkId: undefined,
        retrievalDocumentId: "retrieval-low",
        documentMetadata: {},
        sourceRank: 2,
        score: 0.1,
        confidence: 0.55,
      },
    ]));

    const context = await collectRetrievalContext([source], "payslip", 5, 0.70);

    expect(context.matches).toHaveLength(1);
    expect(context.matches[0]).toMatchObject({
      evidence: "high",
      documentId: "doc-high",
      chunkId: "chunk-high",
      retrievalDocumentId: "retrieval-high",
      sourceRank: 1,
      contextRank: 1,
      score: 0.8,
      confidence: 0.9,
    });
    expect(context.diagnostics).toMatchObject({
      candidateMatchCount: 2,
      retainedMatchCount: 1,
      filteredMatchCount: 1,
      matchCount: 1,
      contributingSourceCount: 1,
    });
  });

  it("accepts confidence exactly equal to minConfidence and leaves fewer-than-k results", async () => {
    const source = createSource("TestSource");
    registerContextSource(source, createAdapter(async () => [
      {
        evidence: "boundary",
        documentId: "doc",
        chunkId: undefined,
        retrievalDocumentId: "retrieval",
        documentMetadata: {},
        sourceRank: 1,
        score: 0.4,
        confidence: 0.70,
      },
    ]));

    const context = await collectRetrievalContext([source], "query", 5, 0.70);

    expect(context.matches).toHaveLength(1);
    expect(context.matches[0]?.contextRank).toBe(1);
  });

  it("returns empty matches and zero retained diagnostics when all candidates are filtered", async () => {
    const source = createSource("TestSource");
    registerContextSource(source, createAdapter(async () => [
      {
        evidence: "low",
        documentId: "doc",
        chunkId: undefined,
        retrievalDocumentId: "retrieval",
        documentMetadata: {},
        sourceRank: 1,
        score: -0.1,
        confidence: 0.45,
      },
    ]));

    const context = await collectRetrievalContext([source], "query", 5, 0.70);

    expect(context.matches).toEqual([]);
    expect(context.diagnostics).toMatchObject({
      candidateMatchCount: 1,
      retainedMatchCount: 0,
      filteredMatchCount: 1,
      matchCount: 0,
      contributingSourceCount: 0,
      evidenceCharacterCount: 0,
      sourceCoverage: 0,
    });
  });

  it("returns empty results for unsupported sources and keeps fewer-than-k matches", async () => {
    const unsupported = createSource("CustomSource");
    const empty = await collectRetrievalContext([unsupported], "empty", 3);
    expect(empty.matches).toEqual([]);
    expect(empty.diagnostics).toMatchObject({
      participatingSourceCount: 0,
      matchCount: 0,
      contributingSourceCount: 0,
    });

    const source = createSource("TestSource");
    const adapter = createAdapter(async () => [
      {
        evidence: "Hi 🙂",
        documentId: "doc",
        chunkId: undefined,
        retrievalDocumentId: "doc",
        documentMetadata: {},
        sourceRank: 1,
        score: 0.8,
        confidence: 0.9,
      },
    ]);
    registerContextSource(source, adapter);
    const context = await collectRetrievalContext([source], "query", 5);

    expect(context.matches).toHaveLength(1);
    expect(context.matches[0]!.contextRank).toBe(1);
    expect(context.diagnostics).toMatchObject({
      participatingSourceCount: 1,
      successfulSourceCount: 1,
      contributingSourceCount: 1,
      matchCount: 1,
      evidenceCharacterCount: 4,
      sourceCoverage: 1,
    });
  });

  it("initializes every participating source concurrently and rejects before searching on failure", async () => {
    const first = createSource("First");
    const second = createSource("Second");
    const failure = new Error("initialization failed");
    const firstAdapter = createAdapter(vi.fn(async () => []));
    const secondAdapter = createAdapter(vi.fn(async () => []));
    firstAdapter.initialize = vi.fn(async () => { throw failure; });
    secondAdapter.initialize = vi.fn(async () => {});
    registerContextSource(first, firstAdapter);
    registerContextSource(second, secondAdapter);

    await expect(collectRetrievalContext([first, second], "query", 2)).rejects.toBe(failure);

    expect(firstAdapter.initialize).toHaveBeenCalledOnce();
    expect(secondAdapter.initialize).toHaveBeenCalledOnce();
    expect(firstAdapter.searchMany).not.toHaveBeenCalled();
    expect(secondAdapter.searchMany).not.toHaveBeenCalled();
  });

  it("forwards the requested global limit to every participating retriever", async () => {
    const first = createSource("First");
    const second = createSource("Second");
    const evidence = {
      evidence: "Evidence",
      documentId: "doc",
      chunkId: undefined,
      retrievalDocumentId: "doc",
      documentMetadata: {},
      sourceRank: 1,
      score: 1,
      confidence: 1,
    };
    const firstSearch = vi.fn(async () => [evidence]);
    const secondSearch = vi.fn(async () => [evidence]);
    registerContextSource(first, createAdapter(firstSearch));
    registerContextSource(second, createAdapter(secondSearch));

    const context = await collectRetrievalContext([first, second], "query", 3);

    expect(firstSearch).toHaveBeenCalledWith("query", 3);
    expect(secondSearch).toHaveBeenCalledWith("query", 3);
    expect(context.matches).toHaveLength(2);
  });

  it("globally orders by confidence then source/rank and preserves duplicate evidence", async () => {
    const first = createSource("RepeatedName");
    const second = createSource("RepeatedName");
    const makeEvidence = (
      evidence: string,
      sourceRank: number,
      confidence: number,
      retrievalDocumentId: string,
    ) => ({
      evidence,
      documentId: retrievalDocumentId,
      chunkId: undefined,
      retrievalDocumentId,
      documentMetadata: {},
      sourceRank,
      score: confidence * 2 - 1,
      confidence,
    });
    registerContextSource(first, createAdapter(async () => [
      makeEvidence("first high", 1, 0.9, "first-high"),
      makeEvidence("Repeated", 2, 0.8, "same-document"),
      makeEvidence("first tie", 3, 0.8, "first-tie"),
    ]));
    registerContextSource(second, createAdapter(async () => [
      makeEvidence("second high", 1, 0.95, "second-high"),
      makeEvidence("Repeated", 1, 0.8, "same-document"),
      makeEvidence("second tie", 2, 0.8, "second-tie"),
    ]));

    const context = await collectRetrievalContext([first, second], "query", 5);

    expect(context.matches.map(({ evidence, sourceIndex, sourceRank, contextRank }) => ({
      evidence,
      sourceIndex,
      sourceRank,
      contextRank,
    }))).toEqual([
      { evidence: "second high", sourceIndex: 1, sourceRank: 1, contextRank: 1 },
      { evidence: "first high", sourceIndex: 0, sourceRank: 1, contextRank: 2 },
      { evidence: "Repeated", sourceIndex: 0, sourceRank: 2, contextRank: 3 },
      { evidence: "first tie", sourceIndex: 0, sourceRank: 3, contextRank: 4 },
      { evidence: "Repeated", sourceIndex: 1, sourceRank: 1, contextRank: 5 },
    ]);
    expect(context.matches.filter((match) => match.retrievalDocumentId === "same-document")).toHaveLength(2);
    expect(context.matches).toHaveLength(5);
  });

  it("returns partial results with immutable value-free search failure diagnostics", async () => {
    const successful = createSource("SuccessfulSource");
    const empty = createSource("EmptySource");
    const failed = createSource("PrivateSource");
    const evidence = {
      evidence: "Hi🙂",
      documentId: "doc",
      chunkId: undefined,
      retrievalDocumentId: "doc",
      documentMetadata: { recordIndex: 2 },
      sourceRank: 1,
      score: 0.8,
      confidence: 0.9,
    };
    registerContextSource(successful, createAdapter(async () => [evidence]));
    registerContextSource(empty, createAdapter(async () => []));
    registerContextSource(failed, createAdapter(async () => {
      throw new Error("private query and payload must not leak");
    }));

    const context = await collectRetrievalContext([successful, empty, failed], "secret query", 5);

    expect(context.matches).toHaveLength(1);
    expect(context.diagnostics).toEqual({
      candidateMatchCount: 1,
      retainedMatchCount: 1,
      filteredMatchCount: 0,
      participatingSourceCount: 3,
      successfulSourceCount: 2,
      failedSourceCount: 1,
      contributingSourceCount: 1,
      matchCount: 1,
      evidenceCharacterCount: 3,
      sourceCoverage: 1 / 3,
      failures: [{ sourceName: "TestSource", sourceIndex: 2, code: "search_failed" }],
    });
    expect(Object.isFrozen(context.diagnostics)).toBe(true);
    expect(Object.isFrozen(context.diagnostics.failures)).toBe(true);
    expect(JSON.stringify(context.diagnostics)).not.toContain("private");
    expect(JSON.stringify(context.diagnostics)).not.toContain("secret query");
    expect(JSON.stringify(context.diagnostics)).not.toContain("recordIndex");
  });

  it("returns an empty package and a failure per source when every search fails", async () => {
    const first = createSource("First");
    const second = createSource("Second");
    registerContextSource(first, createAdapter(async () => { throw new Error("first failure"); }));
    registerContextSource(second, createAdapter(async () => { throw new Error("second failure"); }));

    const context = await collectRetrievalContext([first, second], "query", 2);

    expect(context.matches).toEqual([]);
    expect(context.diagnostics).toMatchObject({
      participatingSourceCount: 2,
      successfulSourceCount: 0,
      failedSourceCount: 2,
      contributingSourceCount: 0,
      matchCount: 0,
      evidenceCharacterCount: 0,
      sourceCoverage: 0,
      failures: [
        { sourceName: "TestSource", sourceIndex: 0, code: "search_failed" },
        { sourceName: "TestSource", sourceIndex: 1, code: "search_failed" },
      ],
    });
  });
});