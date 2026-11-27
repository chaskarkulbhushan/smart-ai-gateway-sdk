import { describe, expect, it, vi } from "vitest";
import { BrowserEmbeddingService } from "../embeddings/BrowserEmbeddingService.js";
import { DefaultSemanticRetriever } from "../retrieval/SemanticRetriever.js";
import { JsonSource } from "../sources/JsonSource.js";
import type { JsonRecord, JsonSourceOptions } from "../sources/JsonSourceTypes.js";
import type { KnowledgeSource } from "../sources/KnowledgeSource.js";

function createOptions(records: readonly JsonRecord[]): JsonSourceOptions {
  return {
    records,
    searchableFields: ["title"],
    answerField: "answer",
    embeddingService: { initialize: vi.fn(async () => {}), getEmbedding: vi.fn(async () => [1, 0]) },
  };
}

describe("JsonSource validation", () => {
  it("rejects invalid configuration before requesting embeddings", () => {
    const options = createOptions([{ title: "title", answer: "answer" }]);
    for (const patch of [
      { records: null },
      { searchableFields: [] },
      { searchableFields: ["title", "title"] },
      { searchableFields: ["title..name"] },
      { answerField: "" },
      { invalidRecordPolicy: "unknown" },
      { retainRecord: "yes" },
    ]) {
      expect(() => new JsonSource({ ...options, ...patch } as JsonSourceOptions)).toThrow(TypeError);
    }
    expect(options.embeddingService!.getEmbedding).not.toHaveBeenCalled();
  });

  it("rejects invalid answers, search values, and non-JSON data in strict mode", () => {
    const cyclic: Record<string, unknown> = { title: "title", answer: "answer" };
    cyclic.self = cyclic;
    const records: unknown[] = [
      {},
      { title: "title" },
      { title: "title", answer: " " },
      { title: "title", answer: 42 },
      { title: " ", answer: "answer" },
      { title: [], answer: "answer" },
      { title: {}, answer: "answer" },
      { title: "title", answer: "answer", extra: Infinity },
      { title: "title", answer: "answer", extra: undefined },
      { title: "title", answer: "answer", extra: () => {} },
      { title: "title", answer: "answer", extra: new Date() },
      cyclic,
      [],
      null,
    ];
    for (const record of records) {
      const options = createOptions([record as JsonRecord]);
      expect(() => new JsonSource(options)).toThrow(TypeError);
      expect(options.embeddingService!.getEmbedding).not.toHaveBeenCalled();
    }
  });

  it("accepts empty input and nested JSON in unselected fields", () => {
    expect(() => new JsonSource(createOptions([]))).not.toThrow();
    expect(() => new JsonSource(createOptions([{
      title: "title",
      answer: "answer",
      extra: { values: [null, true, 3, { text: "value" }] },
    }]))).not.toThrow();
  });

  it("skips invalid records with stable, value-free diagnostics in original order", async () => {
    const options = createOptions([
      { title: "first", answer: "one" },
      { title: "secret", answer: "", extra: Infinity },
      { title: [], answer: "" },
      { title: [], answer: "answer" },
      { title: "last", answer: "two" },
    ]);
    const source = new JsonSource({ ...options, invalidRecordPolicy: "skip" });
    const diagnostics = source.getDiagnostics();
    expect(diagnostics).toEqual([
      { recordIndex: 1, code: "invalid_json" },
      { recordIndex: 2, code: "invalid_answer", path: "answer" },
      { recordIndex: 3, code: "invalid_searchable_field", path: "title" },
    ]);
    expect(Object.isFrozen(diagnostics)).toBe(true);
    expect(diagnostics.every(Object.isFrozen)).toBe(true);
    expect(JSON.stringify(diagnostics)).not.toContain("secret");
    await source.initialize();
    expect(options.embeddingService!.getEmbedding).toHaveBeenCalledTimes(2);
    expect(source.getDiagnostics()).toEqual(diagnostics);
  });

  it("returns no result or embeddings when all records are skipped", async () => {
    const options = createOptions([{ title: "title", answer: "" }, { title: [], answer: "answer" }]);
    const source = new JsonSource({ ...options, invalidRecordPolicy: "skip" });
    expect(source.getDiagnostics()).toHaveLength(2);
    await source.initialize();
    await expect(source.search("query")).resolves.toBeNull();
    expect(options.embeddingService!.getEmbedding).not.toHaveBeenCalled();
  });
});

describe("JsonSource projection", () => {
  it("snapshots ordered path projections and preserves original indices and ties", async () => {
    const records = [
      { product: { name: "Billing\nService: A" }, count: 3, enabled: false, answer: " first " },
      { product: { name: "skipped" }, count: 1, enabled: true, answer: "" },
      { product: { name: "Other" }, count: 0, enabled: true, answer: "second" },
    ];
    const fields = ["product.name", "missing", "count", "enabled"];
    const embeddingService = { initialize: vi.fn(async () => {}), getEmbedding: vi.fn(async () => [1, 0]) };
    const initializeSpy = vi.spyOn(DefaultSemanticRetriever.prototype, "initialize");
    try {
      const source = new JsonSource({
        records,
        searchableFields: fields,
        answerField: "answer",
        embeddingService,
        invalidRecordPolicy: "skip",
      });
      records[0]!.product.name = "changed";
      records[0]!.answer = "changed";
      fields.reverse();
      records.reverse();

      await expect(source.search("query")).resolves.toEqual({ answer: " first ", confidence: 1 });
      expect(initializeSpy.mock.calls[0]![0]).toEqual([
        {
          id: "json:0",
          text: "product.name: Billing\nService: A\ncount: 3\nenabled: false",
          payload: { answer: " first " },
          metadata: { recordIndex: 0 },
        },
        {
          id: "json:2",
          text: "product.name: Other\ncount: 0\nenabled: true",
          payload: { answer: "second" },
          metadata: { recordIndex: 2 },
        },
      ]);
      expect(embeddingService.getEmbedding).toHaveBeenNthCalledWith(1, "product.name: Billing\nService: A\ncount: 3\nenabled: false");
    } finally {
      initializeSpy.mockRestore();
    }
  });

  it("retains an immutable independent record only when explicitly requested", async () => {
    const record = { title: "public", answer: "answer", private: { notes: ["sensitive"] } };
    const options = createOptions([record]);
    const initializeSpy = vi.spyOn(DefaultSemanticRetriever.prototype, "initialize");
    try {
      const source = new JsonSource({ ...options, retainRecord: true });
      record.private.notes[0] = "changed";
      await expect(source.search("query")).resolves.toEqual({ answer: "answer", confidence: 1 });
      const documents = initializeSpy.mock.calls[0]![0];
      const payload = documents[0]!.payload as { answer: string; record: typeof record };
      expect(payload.record).toEqual({ title: "public", answer: "answer", private: { notes: ["sensitive"] } });
      expect(Object.isFrozen(payload.record)).toBe(true);
      expect(Object.isFrozen(payload.record.private)).toBe(true);
      expect(Object.isFrozen(payload.record.private.notes)).toBe(true);
      expect(options.embeddingService!.getEmbedding).toHaveBeenNthCalledWith(1, "title: public");

      initializeSpy.mockClear();
      const minimized = new JsonSource(options);
      await minimized.initialize();
      expect(initializeSpy.mock.calls[0]![0][0]!.payload).toEqual({ answer: "answer" });
    } finally {
      initializeSpy.mockRestore();
    }
  });
});

describe("JsonSource retrieval", () => {
  it("retains provenance internally without exposing it through the knowledge result", async () => {
    const searchSpy = vi.spyOn(DefaultSemanticRetriever.prototype, "search");
    try {
      const source = new JsonSource({
        ...createOptions([{ title: "title", answer: "answer", secret: "not public" }]),
        retainRecord: true,
      });
      await expect(source.search("query")).resolves.toEqual({ answer: "answer", confidence: 1 });
      const result = await searchSpy.mock.results[0]!.value;
      expect(result).toMatchObject({
        document: {
          id: "json:0",
          metadata: { recordIndex: 0 },
          payload: { answer: "answer", record: { secret: "not public" } },
          embedding: [1, 0],
        },
        score: 1,
        confidence: 1,
        rank: 1,
      });
    } finally {
      searchSpy.mockRestore();
    }
  });

  it("uses the shared retriever to select answers and normalize confidence", async () => {
    const vectors: Record<string, number[]> = {
      "title: Billing": [0, 1],
      "title: Password": [1, 0],
      query: [0.6, 0.8],
    };
    const embeddingService = {
      initialize: vi.fn(async () => {}),
      getEmbedding: vi.fn(async (text: string) => vectors[text]!),
    };
    const source: KnowledgeSource = new JsonSource({
      records: [
        { title: "Billing", answer: " billing " },
        { title: "Password", answer: "password" },
      ],
      searchableFields: ["title"],
      answerField: "answer",
      embeddingService,
    });
    expect(source.getName()).toBe("JsonSource");
    await expect(source.search("query")).resolves.toEqual({ answer: " billing ", confidence: 0.9 });
    await source.search("query");
    expect(embeddingService.getEmbedding).toHaveBeenCalledTimes(4);
    expect(embeddingService.getEmbedding).toHaveBeenNthCalledWith(1, "title: Billing");
    expect(embeddingService.getEmbedding).toHaveBeenNthCalledWith(2, "title: Password");
  });

  it("uses the default browser service when no embedding service is provided", async () => {
    const embedding = vi.spyOn(BrowserEmbeddingService.prototype, "getEmbedding").mockResolvedValue([1, 0]);
    try {
      const source = new JsonSource({ records: [{ title: "title", answer: "answer" }], searchableFields: ["title"], answerField: "answer" });
      await expect(source.search("query")).resolves.toEqual({ answer: "answer", confidence: 1 });
      expect(embedding).toHaveBeenCalledTimes(2);
    } finally {
      embedding.mockRestore();
    }
  });

  it("initializes once for concurrent callers and handles an empty source", async () => {
    const options = createOptions([{ title: "one", answer: "one" }, { title: "two", answer: "two" }]);
    const source = new JsonSource(options);
    await Promise.all([source.initialize(), source.initialize(), source.search("query")]);
    await source.initialize();
    expect(options.embeddingService!.getEmbedding).toHaveBeenCalledTimes(3);

    const emptyOptions = createOptions([]);
    const empty = new JsonSource(emptyOptions);
    await empty.initialize();
    await expect(empty.search("query")).resolves.toBeNull();
    expect(emptyOptions.embeddingService!.getEmbedding).not.toHaveBeenCalled();
  });

  it("shares failed initialization and retries atomically even in skip mode", async () => {
    let fail = true;
    const getEmbedding = vi.fn(async (text: string) => {
      if (fail && text === "title: two") throw new Error("embedding failed");
      return [1, 0];
    });
    const source = new JsonSource({
      records: [
        { title: "one", answer: "first" },
        { title: "invalid", answer: "" },
        { title: "two", answer: "second" },
      ],
      searchableFields: ["title"],
      answerField: "answer",
      invalidRecordPolicy: "skip",
      embeddingService: { initialize: vi.fn(async () => {}), getEmbedding },
    });
    const attempts = await Promise.allSettled([source.initialize(), source.initialize()]);
    expect(attempts.map((attempt) => attempt.status)).toEqual(["rejected", "rejected"]);
    expect(getEmbedding).toHaveBeenCalledTimes(2);
    fail = false;
    await expect(source.search("query")).resolves.toEqual({ answer: "first", confidence: 1 });
    expect(getEmbedding).toHaveBeenCalledTimes(5);
    expect(getEmbedding).not.toHaveBeenCalledWith("title: invalid");
  });

  it.each([
    [[NaN, 0], [1, 0]],
    [[1, 0], [Infinity, 0]],
    [[1, 0], [1]],
  ])("rejects invalid or mismatched document vectors and can retry", async (first, second) => {
    let invalid = true;
    const getEmbedding = vi.fn(async (text: string) => {
      if (!invalid) return [1, 0];
      return text === "title: first" ? first : second;
    });
    const source = new JsonSource({
      records: [{ title: "first", answer: "first" }, { title: "second", answer: "second" }],
      searchableFields: ["title"],
      answerField: "answer",
      embeddingService: { initialize: vi.fn(async () => {}), getEmbedding },
    });
    await expect(source.initialize()).rejects.toThrow(RangeError);
    invalid = false;
    await expect(source.search("query")).resolves.toEqual({ answer: "first", confidence: 1 });
    expect(getEmbedding).toHaveBeenCalledTimes(5);
  });

  it.each([[NaN, 0], [1]])("rejects invalid query vectors without losing the index", async (...queryVector) => {
    let invalid = true;
    const getEmbedding = vi.fn(async (text: string) =>
      text === "query" && invalid ? queryVector : [1, 0]);
    const source = new JsonSource({
      records: [{ title: "first", answer: "first" }],
      searchableFields: ["title"],
      answerField: "answer",
      embeddingService: { initialize: vi.fn(async () => {}), getEmbedding },
    });
    await expect(source.search("query")).rejects.toThrow(RangeError);
    invalid = false;
    await expect(source.search("query")).resolves.toEqual({ answer: "first", confidence: 1 });
    expect(getEmbedding).toHaveBeenCalledTimes(3);
  });
});