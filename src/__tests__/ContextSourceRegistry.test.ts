import { describe, expect, it, vi } from "vitest";
import type { KnowledgeSource } from "../sources/KnowledgeSource.js";
import type { ContextSourceAdapter } from "../retrieval/RetrievalContextTypes.js";
import { registerContextSource, resolveContextSources } from "../retrieval/ContextSourceRegistry.js";

function createSource(name: string): KnowledgeSource {
  return {
    initialize: vi.fn(async () => {}),
    search: vi.fn(async () => null),
    getName: () => name,
  };
}

function createAdapter(name: string): ContextSourceAdapter {
  return {
    sourceName: name,
    sourceMetadata: {},
    initialize: vi.fn(async () => {}),
    searchMany: vi.fn(async () => []),
  };
}

describe("context source registry", () => {
  it("resolves only registered instances and assigns distinct registration indices", () => {
    const first = createSource("FAQSource");
    const unsupported = createSource("CustomSource");
    const second = createSource("FAQSource");
    const firstAdapter = createAdapter("FAQSource");
    const secondAdapter = createAdapter("FAQSource");
    registerContextSource(first, firstAdapter);
    registerContextSource(second, secondAdapter);

    const registrations = resolveContextSources([first, unsupported, second, first]);

    expect(registrations.map(({ sourceIndex, adapter }) => [sourceIndex, adapter])).toEqual([
      [0, firstAdapter],
      [1, secondAdapter],
      [2, firstAdapter],
    ]);
    expect(Object.isFrozen(registrations)).toBe(true);
    expect(registrations.every(Object.isFrozen)).toBe(true);
  });
});