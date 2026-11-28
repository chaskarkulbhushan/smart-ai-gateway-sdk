import { describe, expect, it, vi } from "vitest";
import { DefaultSemanticRetriever } from "../retrieval/SemanticRetriever.js";
import { MarkdownSource } from "../sources/MarkdownSource.js";
import type { MarkdownDocument, MarkdownSourceOptions } from "../sources/MarkdownSourceTypes.js";

function createOptions(documents: readonly MarkdownDocument[]): MarkdownSourceOptions {
  return {
    documents,
    embeddingService: {
      initialize: vi.fn(async () => {}),
      getEmbedding: vi.fn(async () => [1, 0]),
    },
  };
}

describe("MarkdownSource construction", () => {
  it("rejects invalid options and documents before requesting embeddings", () => {
    const options = createOptions([{ content: "# Guide" }]);
    const embeddingService = options.embeddingService!;
    const invalidOptions = [
      undefined,
      null,
      {},
      { documents: null },
      { documents: [null] },
      { documents: [{}] },
      { documents: [{ content: 42 }] },
      { documents: [{ content: "text", id: " " }] },
      { documents: [{ content: "text", id: "duplicate" }, { content: "text", id: "duplicate" }] },
      { documents: [{ content: "text", reference: 42 }] },
    ];

    for (const invalid of invalidOptions) {
      expect(() => new MarkdownSource(invalid as MarkdownSourceOptions)).toThrow(TypeError);
    }
    expect(embeddingService.getEmbedding).not.toHaveBeenCalled();
  });

  it("snapshots document fields and top-level metadata with deterministic identities", async () => {
    const metadata = { team: "platform", nested: { retained: true } };
    const document = {
      id: "guide/architecture",
      content: "\r\n# Original\r\n\r\nBody\r\n",
      reference: "architecture.md",
      metadata,
    };
    const options = createOptions([document]);
    const initializeSpy = vi.spyOn(DefaultSemanticRetriever.prototype, "initialize");
    try {
      const source = new MarkdownSource(options);
      document.content = "# Changed";
      document.reference = "changed.md";
      document.id = "changed-id";
      metadata.team = "changed";

      await source.initialize();

      expect(source.getName()).toBe("MarkdownSource");
      expect(initializeSpy.mock.calls[0]![0]).toEqual([
        {
          id: "markdown:provided:guide%2Farchitecture:chunk:0",
          text: "Original\nBody",
          payload: { answer: "# Original\n\nBody" },
          metadata: {
            documentId: "guide/architecture",
            reference: "architecture.md",
            metadata: { team: "platform", nested: { retained: true } },
            headingPath: ["Original"],
            headingDepth: 1,
            chunkIndex: 0,
          },
        },
      ]);
      expect(Object.isFrozen(initializeSpy.mock.calls[0]![0][0]!.metadata.metadata)).toBe(true);
    } finally {
      initializeSpy.mockRestore();
    }
  });

  it("generates deterministic ids and omits empty documents", async () => {
    const source = new MarkdownSource(createOptions([
      { content: "  \r\n  " },
      { content: "# First" },
      { content: "# Second", id: "second" },
    ]));
    const initializeSpy = vi.spyOn(DefaultSemanticRetriever.prototype, "initialize");
    try {
      await source.initialize();
      expect(initializeSpy.mock.calls[0]![0].map((document) => document.id)).toEqual([
        "markdown:generated:1:chunk:0",
        "markdown:provided:second:chunk:0",
      ]);
    } finally {
      initializeSpy.mockRestore();
    }
  });

  it("returns null without embeddings for empty and whitespace-only collections", async () => {
    const emptyOptions = createOptions([]);
    const empty = new MarkdownSource(emptyOptions);
    await empty.initialize();
    await expect(empty.search("query")).resolves.toBeNull();
    expect(emptyOptions.embeddingService!.getEmbedding).not.toHaveBeenCalled();

    const whitespaceOptions = createOptions([
      { content: "" },
      { content: " \t\r\n  " },
    ]);
    const whitespace = new MarkdownSource(whitespaceOptions);
    await whitespace.initialize();
    await expect(whitespace.search("query")).resolves.toBeNull();
    expect(whitespaceOptions.embeddingService!.getEmbedding).not.toHaveBeenCalled();
  });

  it("preserves document order and supplies empty optional provenance", async () => {
    const source = new MarkdownSource(createOptions([
      { id: "first", content: "First document", reference: "first.md", metadata: { team: "one" } },
      { content: "Second document" },
    ]));
    const initializeSpy = vi.spyOn(DefaultSemanticRetriever.prototype, "initialize");
    try {
      await source.initialize();
      const documents = initializeSpy.mock.calls[0]![0];

      expect(documents.map((document) => document.id)).toEqual([
        "markdown:provided:first:chunk:0",
        "markdown:generated:1:chunk:0",
      ]);
      expect(documents.map((document) => document.metadata)).toEqual([
        {
          documentId: "first",
          reference: "first.md",
          metadata: { team: "one" },
          headingPath: [],
          headingDepth: 0,
          chunkIndex: 0,
        },
        {
          documentId: "markdown-document:1",
          reference: undefined,
          metadata: {},
          headingPath: [],
          headingDepth: 0,
          chunkIndex: 0,
        },
      ]);
    } finally {
      initializeSpy.mockRestore();
    }
  });

  it("creates deterministic chunks with nested, repeated, skipped, and shallower heading paths", async () => {
    const source = new MarkdownSource(createOptions([{
      id: "sections",
      content: "Preamble text\n\n## Root\n\nRoot body\n\n#### Child\n\nChild body\n\n#### Child\n\nRepeated body\n\n## Return\n\n## Empty tail",
    }]));
    const initializeSpy = vi.spyOn(DefaultSemanticRetriever.prototype, "initialize");
    try {
      await source.initialize();
      const documents = initializeSpy.mock.calls[0]![0];

      expect(documents.map((document) => ({
        id: document.id,
        answer: document.payload.answer,
        headingPath: document.metadata.headingPath,
        headingDepth: document.metadata.headingDepth,
        chunkIndex: document.metadata.chunkIndex,
      }))).toEqual([
        {
          id: "markdown:provided:sections:chunk:0",
          answer: "Preamble text",
          headingPath: [],
          headingDepth: 0,
          chunkIndex: 0,
        },
        {
          id: "markdown:provided:sections:chunk:1",
          answer: "## Root\n\nRoot body",
          headingPath: ["Root"],
          headingDepth: 2,
          chunkIndex: 1,
        },
        {
          id: "markdown:provided:sections:chunk:2",
          answer: "#### Child\n\nChild body",
          headingPath: ["Root", "Child"],
          headingDepth: 4,
          chunkIndex: 2,
        },
        {
          id: "markdown:provided:sections:chunk:3",
          answer: "#### Child\n\nRepeated body",
          headingPath: ["Root", "Child"],
          headingDepth: 4,
          chunkIndex: 3,
        },
        {
          id: "markdown:provided:sections:chunk:4",
          answer: "## Return",
          headingPath: ["Return"],
          headingDepth: 2,
          chunkIndex: 4,
        },
        {
          id: "markdown:provided:sections:chunk:5",
          answer: "## Empty tail",
          headingPath: ["Empty tail"],
          headingDepth: 2,
          chunkIndex: 5,
        },
      ]);
    } finally {
      initializeSpy.mockRestore();
    }
  });

  it("uses setext heading line maps for section boundaries", async () => {
    const source = new MarkdownSource(createOptions([{
      id: "setext",
      content: "Title\n=====\n\nBody\n\nSubsection\n-----------\n\nText",
    }]));
    const initializeSpy = vi.spyOn(DefaultSemanticRetriever.prototype, "initialize");
    try {
      await source.initialize();
      const documents = initializeSpy.mock.calls[0]![0];

      expect(documents.map((document) => ({
        answer: document.payload.answer,
        headingPath: document.metadata.headingPath,
        headingDepth: document.metadata.headingDepth,
      }))).toEqual([
        {
          answer: "Title\n=====\n\nBody",
          headingPath: ["Title"],
          headingDepth: 1,
        },
        {
          answer: "Subsection\n-----------\n\nText",
          headingPath: ["Title", "Subsection"],
          headingDepth: 2,
        },
      ]);
    } finally {
      initializeSpy.mockRestore();
    }
  });

  it("projects Markdown constructs into exact searchable text", async () => {
    const source = new MarkdownSource(createOptions([{
      id: "projection",
      content: [
        "# **Guide**",
        "",
        "Intro **bold** *emphasis* and `inline` [docs](https://example.test \"title\").",
        "",
        "- first item",
        "- second *item*",
        "",
        "```ts",
        "const answer = 42;",
        "```",
        "",
        "## *Setup*",
        "",
        "Use `npm test`.",
        "",
        "```js extra",
        "console.log('ready');",
        "```",
      ].join("\n"),
    }]));
    const initializeSpy = vi.spyOn(DefaultSemanticRetriever.prototype, "initialize");
    try {
      await source.initialize();
      const documents = initializeSpy.mock.calls[0]![0];

      expect(documents.map((document) => document.text)).toEqual([
        "Guide\nIntro bold emphasis and inline docs.\nfirst item\nsecond item\nconst answer = 42;",
        "Guide\nSetup\nUse npm test.\nconsole.log('ready');",
      ]);
      expect(documents[0]!.payload.answer).toBe(
        "# **Guide**\n\nIntro **bold** *emphasis* and `inline` [docs](https://example.test \"title\").\n\n- first item\n- second *item*\n\n```ts\nconst answer = 42;\n```",
      );
      expect(documents[0]!.text).not.toContain("example.test");
      expect(documents[0]!.text).not.toContain("```ts");
    } finally {
      initializeSpy.mockRestore();
    }
  });

  it("preserves normalized Markdown answers and trims only boundary blank lines", async () => {
    const source = new MarkdownSource(createOptions([{
      id: "formatting",
      content: " \t\r\n# **Guide**\r\n\r\nText [label](https://example.test \"title\") and `code`.\r\n\r\n```ts\r\n\r\nconst x = 1;\r\n\r\n```\r\n\r\n \t\r\nSection\r\n-------\r\n\r\nTail",
    }]));
    const initializeSpy = vi.spyOn(DefaultSemanticRetriever.prototype, "initialize");
    try {
      await source.initialize();
      const documents = initializeSpy.mock.calls[0]![0];

      expect(documents.map((document) => document.payload.answer)).toEqual([
        "# **Guide**\n\nText [label](https://example.test \"title\") and `code`.\n\n```ts\n\nconst x = 1;\n\n```",
        "Section\n-------\n\nTail",
      ]);
      expect(documents.every((document) => !document.payload.answer.includes("\r"))).toBe(true);
    } finally {
      initializeSpy.mockRestore();
    }
  });

  it("retains winning chunk provenance internally without exposing it publicly", async () => {
    const embeddingService = {
      initialize: vi.fn(async () => {}),
      getEmbedding: vi.fn(async (text: string) => {
        if (text === "First\nAlpha") return [0, 1];
        if (text === "First\nSecond\nBeta" || text === "query") return [1, 0];
        throw new Error(`Unexpected embedding input: ${text}`);
      }),
    };
    const source = new MarkdownSource({
      documents: [{
        id: "handbook",
        reference: "handbook.md",
        metadata: { team: "platform" },
        content: "# First\n\nAlpha\n\n## Second\n\nBeta",
      }],
      embeddingService,
    });
    const searchSpy = vi.spyOn(DefaultSemanticRetriever.prototype, "search");
    try {
      const result = await source.search("query");
      const retrieval = await searchSpy.mock.results[0]!.value;

      expect(result).toEqual({ answer: "## Second\n\nBeta", confidence: 1 });
      expect(Object.keys(result!)).toEqual(["answer", "confidence"]);
      expect(retrieval?.document.metadata).toEqual({
        documentId: "handbook",
        reference: "handbook.md",
        metadata: { team: "platform" },
        headingPath: ["First", "Second"],
        headingDepth: 2,
        chunkIndex: 1,
      });
    } finally {
      searchSpy.mockRestore();
    }
  });

  it("does not truncate large unheaded documents", async () => {
    const content = `Start ${"documentation ".repeat(12_000)}End`;
    const source = new MarkdownSource(createOptions([{ content }]));
    const initializeSpy = vi.spyOn(DefaultSemanticRetriever.prototype, "initialize");
    try {
      await source.initialize();
      const documents = initializeSpy.mock.calls[0]![0];

      expect(documents).toHaveLength(1);
      expect(documents[0]!.text).toBe(content);
      expect(documents[0]!.payload.answer).toBe(content);
    } finally {
      initializeSpy.mockRestore();
    }
  });

  it("preserves malformed Markdown source without inventing answer text", async () => {
    const unclosedFence = "# Code\n\n```ts\nconst answer = 42;\n## still code";
    const unmatchedDelimiter = "# Syntax\n\n**unmatched";
    const source = new MarkdownSource(createOptions([
      { content: unclosedFence },
      { content: unmatchedDelimiter },
    ]));
    const initializeSpy = vi.spyOn(DefaultSemanticRetriever.prototype, "initialize");
    try {
      await source.initialize();
      const documents = initializeSpy.mock.calls[0]![0];

      expect(documents.map((document) => document.payload.answer)).toEqual([
        unclosedFence,
        unmatchedDelimiter,
      ]);
      expect(documents[0]!.text).toBe("Code\nconst answer = 42;\n## still code");
      expect(documents[1]!.text).toBe("Syntax\n**unmatched");
    } finally {
      initializeSpy.mockRestore();
    }
  });

  it("uses shared ranking, confidence, and first-registered tie behavior", async () => {
    const vectors: Record<string, number[]> = {
      "Billing\nInvoices": [0, 1],
      "Password\nReset": [1, 0],
      query: [0.6, 0.8],
      "First\nAlpha": [1, 0],
      "Second\nBeta": [1, 0],
      tie: [1, 0],
    };
    const embeddingService = {
      initialize: vi.fn(async () => {}),
      getEmbedding: vi.fn(async (text: string) => vectors[text]!),
    };
    const source = new MarkdownSource({
      documents: [
        { content: "# Billing\n\nInvoices" },
        { content: "# Password\n\nReset" },
      ],
      embeddingService,
    });
    const ranked = await source.search("query");
    expect(ranked?.answer).toBe("# Billing\n\nInvoices");
    expect(ranked?.confidence).toBeCloseTo(0.9);

    const tiedSource = new MarkdownSource({
      documents: [
        { content: "# First\n\nAlpha" },
        { content: "# Second\n\nBeta" },
      ],
      embeddingService,
    });
    await expect(tiedSource.search("tie")).resolves.toEqual({
      answer: "# First\n\nAlpha",
      confidence: 1,
    });
  });

  it("shares explicit and lazy initialization across concurrent callers", async () => {
    const getEmbedding = vi.fn(async () => [1, 0]);
    const source = new MarkdownSource({
      documents: [
        { content: "# First\n\nBody one" },
        { content: "# Second\n\nBody two" },
      ],
      embeddingService: { initialize: vi.fn(async () => {}), getEmbedding },
    });

    await Promise.all([source.initialize(), source.initialize(), source.search("query")]);
    await source.initialize();

    expect(getEmbedding).toHaveBeenCalledTimes(3);
    expect(getEmbedding).toHaveBeenCalledWith("First\nBody one");
    expect(getEmbedding).toHaveBeenCalledWith("Second\nBody two");
    expect(getEmbedding).toHaveBeenCalledWith("query");
  });

  it("installs no partial index after failure and retries all chunks", async () => {
    let shouldFail = true;
    const getEmbedding = vi.fn(async (text: string) => {
      if (shouldFail && text === "Second\nBeta") {
        throw new Error("temporary embedding failure");
      }
      if (text === "Second\nBeta" || text === "query") return [0, 1];
      return [1, 0];
    });
    const source = new MarkdownSource({
      documents: [
        { content: "# First\n\nAlpha" },
        { content: "# Second\n\nBeta" },
      ],
      embeddingService: { initialize: vi.fn(async () => {}), getEmbedding },
    });
    const attempts = await Promise.allSettled([source.initialize(), source.initialize()]);

    expect(attempts.map((attempt) => attempt.status)).toEqual(["rejected", "rejected"]);
    expect(getEmbedding).toHaveBeenCalledTimes(2);
    shouldFail = false;
    await expect(source.search("query")).resolves.toEqual({
      answer: "# Second\n\nBeta",
      confidence: 1,
    });
    expect(getEmbedding).toHaveBeenCalledTimes(5);
  });

  it("propagates invalid document vectors and retries initialization", async () => {
    let invalid = true;
    const getEmbedding = vi.fn(async () => invalid ? [NaN, 0] : [1, 0]);
    const source = new MarkdownSource({
      documents: [{ content: "# Guide\n\nBody" }],
      embeddingService: { initialize: vi.fn(async () => {}), getEmbedding },
    });

    await expect(source.initialize()).rejects.toThrow(RangeError);
    invalid = false;
    await expect(source.initialize()).resolves.toBeUndefined();
    expect(getEmbedding).toHaveBeenCalledTimes(2);
  });

  it("keeps a completed index after an invalid query vector", async () => {
    let invalidQuery = true;
    const getEmbedding = vi.fn(async (text: string) => {
      if (text === "query" && invalidQuery) return [NaN, 0];
      return [1, 0];
    });
    const source = new MarkdownSource({
      documents: [{ content: "# Guide\n\nBody" }],
      embeddingService: { initialize: vi.fn(async () => {}), getEmbedding },
    });

    await expect(source.search("query")).rejects.toThrow(RangeError);
    invalidQuery = false;
    await expect(source.search("query")).resolves.toEqual({
      answer: "# Guide\n\nBody",
      confidence: 1,
    });
    expect(getEmbedding).toHaveBeenCalledTimes(3);
  });
});