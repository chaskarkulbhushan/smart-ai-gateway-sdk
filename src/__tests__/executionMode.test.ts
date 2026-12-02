import { describe, expect, it } from "vitest";
import { SmartAIGateway } from "../core/SmartAIGateway.js";
import type { KnowledgeSource } from "../sources/KnowledgeSource.js";
import type { ProviderAdapter } from "../providers/ProviderAdapter.js";
import { selectEligibleProviders } from "../providers/selectEligibleProviders.js";

const source: KnowledgeSource = {
  async initialize() {},
  async search() { return null; },
  getName() { return "test"; },
};

function createProvider(provider: string, providerType: "local" | "remote"): ProviderAdapter {
  return {
    provider,
    providerType,
    metadata: {},
    async generate() {
      return { answer: "answer", provider, providerType };
    },
  };
}

describe("gateway execution modes", () => {
  const providers = [
    createProvider("remote-first", "remote"),
    createProvider("local-one", "local"),
    createProvider("local-two", "local"),
    createProvider("remote-two", "remote"),
  ];

  it("defaults to retrieval-only with no configured providers", () => {
    const gateway = new SmartAIGateway({ sources: [source] });

    expect(gateway.executionMode).toBe("retrieval-only");
    expect(gateway.providers).toEqual([]);
    expect(selectEligibleProviders(gateway.executionMode, providers)).toEqual([]);
  });

  it("selects only local providers in local-ai mode", () => {
    expect(selectEligibleProviders("local-ai", providers).map(({ provider }) => provider))
      .toEqual(["local-one", "local-two"]);
  });

  it("places local providers before remote providers in hybrid mode and preserves order", () => {
    expect(selectEligibleProviders("hybrid", providers).map(({ provider }) => provider))
      .toEqual(["local-one", "local-two", "remote-first", "remote-two"]);
  });

  it("validates mode and generation settings at construction", () => {
    expect(() => new SmartAIGateway({
      sources: [source],
      executionMode: "cloud" as never,
    })).toThrow("executionMode must be retrieval-only, local-ai, or hybrid.");
    expect(() => new SmartAIGateway({
      sources: [source],
      generation: { timeoutMs: 0 },
    })).toThrow("generation.timeoutMs must be a finite positive number.");
  });
});