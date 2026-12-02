import { describe, expect, it, vi } from "vitest";
import { AzureOpenAIAdapter } from "../providers/AzureOpenAIAdapter.js";
import type { ProviderGenerationRequest } from "../providers/ProviderAdapter.js";

const request: ProviderGenerationRequest = {
  query: "How do I reset my password?",
  evidence: [{
    reference: "FAQSource:faq%3A0",
    evidence: "Use the reset link on the sign-in page.",
    sourceName: "FAQSource",
    documentId: "faq:0",
    sourceRank: 1,
    contextRank: 1,
    score: 0.8,
    confidence: 0.9,
  }],
  execution: {
    mode: "hybrid",
    timeoutMs: 3000,
    temperature: 0.2,
    maxTokens: 200,
  },
};

describe("AzureOpenAIAdapter", () => {
  it("sends the configured deployment request and normalizes provider identity/model", async () => {
    const credential = vi.fn(async () => "runtime-secret");
    const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response(JSON.stringify({
      model: "gpt-4.1",
      choices: [{ message: { content: "Use the reset link." } }],
    }), { status: 200, headers: { "content-type": "application/json" } }));
    const adapter = new AzureOpenAIAdapter({
      endpoint: "https://example.openai.azure.com/",
      deployment: "support-chat",
      apiVersion: "2024-10-21",
      credential: { type: "api-key", getCredential: credential },
      fetch,
    });

    await expect(adapter.generate(request)).resolves.toEqual({
      answer: "Use the reset link.",
      provider: "azure-openai",
      providerType: "remote",
      model: "gpt-4.1",
    });
    expect(adapter.metadata).toEqual({
      endpoint: "https://example.openai.azure.com",
      deployment: "support-chat",
      apiVersion: "2024-10-21",
    });
    expect(credential).toHaveBeenCalledOnce();
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe("https://example.openai.azure.com/openai/deployments/support-chat/chat/completions?api-version=2024-10-21");
    expect(init?.headers).toMatchObject({ "api-key": "runtime-secret" });
    expect(JSON.parse(String(init?.body))).toEqual({
      messages: [
        {
          role: "system",
          content: "Answer using only the supplied evidence. If it is insufficient, say so. Do not invent citations.",
        },
        {
          role: "user",
          content: "Question:\nHow do I reset my password?\n\nEvidence:\n[FAQSource:faq%3A0] Use the reset link on the sign-in page.",
        },
      ],
      temperature: 0.2,
      max_tokens: 200,
    });
  });

  it("rejects incomplete or insecure configuration before fetch", () => {
    const fetch = vi.fn<typeof globalThis.fetch>();
    const credential = { type: "bearer" as const, getCredential: async () => "token" };

    expect(() => new AzureOpenAIAdapter({
      endpoint: "https://example.openai.azure.com",
      deployment: "",
      apiVersion: "2024-10-21",
      credential,
      fetch,
    })).toThrow("Azure OpenAI deployment must be a non-empty string.");
    expect(() => new AzureOpenAIAdapter({
      endpoint: "http://example.openai.azure.com",
      deployment: "support-chat",
      apiVersion: "2024-10-21",
      credential,
      fetch,
    })).toThrow("Azure OpenAI endpoint must be an HTTPS URL without credentials or query values.");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("redacts runtime credential callback and provider transport errors", async () => {
    const secret = "do-not-leak-this-key";
    const unavailableCredential = new AzureOpenAIAdapter({
      endpoint: "https://example.openai.azure.com",
      deployment: "support-chat",
      apiVersion: "2024-10-21",
      credential: {
        type: "api-key",
        getCredential: async () => { throw new Error(secret); },
      },
      fetch: vi.fn(),
    });
    const credentialError = await unavailableCredential.generate(request).catch((error: unknown) => error);
    expect(credentialError).toBeInstanceOf(Error);
    expect((credentialError as Error).message).toBe("Azure OpenAI runtime credential is unavailable.");
    expect((credentialError as Error).message).not.toContain(secret);

    const failedFetch = vi.fn<typeof globalThis.fetch>(async () => new Response(secret, { status: 401 }));
    const adapter = new AzureOpenAIAdapter({
      endpoint: "https://example.openai.azure.com",
      deployment: "support-chat",
      apiVersion: "2024-10-21",
      credential: { type: "api-key", getCredential: async () => secret },
      fetch: failedFetch,
    });
    const requestError = await adapter.generate(request).catch((error: unknown) => error);
    expect(requestError).toBeInstanceOf(Error);
    expect((requestError as Error).message).toBe("Azure OpenAI request failed.");
    expect((requestError as Error).message).not.toContain(secret);
    expect(adapter.metadata).not.toHaveProperty("credential");
    expect(adapter.metadata).not.toHaveProperty("apiKey");
  });
});