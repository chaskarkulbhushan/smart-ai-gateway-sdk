import { describe, expect, it } from "vitest";
import type { EmbeddingService } from "../embeddings/EmbeddingService.js";
import type { MarkdownDocument, MarkdownSourceOptions } from "../sources/MarkdownSourceTypes.js";

const document: MarkdownDocument = {
  content: "# Local guide",
  id: "guide",
  reference: "guide.md",
  metadata: { team: "platform" },
};

// @ts-expect-error Markdown content is required.
const missingContent: MarkdownDocument = {};

const documents = [document] as const;
const embeddingService: EmbeddingService = {
  async initialize() {},
  async getEmbedding() { return [1, 0]; },
};
const options: MarkdownSourceOptions = { documents, embeddingService };

describe("Markdown source public types", () => {
  it("accepts readonly documents and an optional embedding service", () => {
    expect(options.documents).toEqual([document]);
    expect(options.embeddingService).toBe(embeddingService);
    expect(missingContent).toEqual({});
  });
});