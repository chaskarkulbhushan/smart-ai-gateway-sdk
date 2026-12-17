import { describe, expect, it } from "vitest";
import {
  BrowserEmbeddingService,
  AzureOpenAIAdapter,
  FAQSource,
  JsonSource,
  MarkdownSource,
  OllamaAdapter,
  SmartAIGateway,
  WebLLMAdapter,
  type AskResult,
  type EmbeddingService,
  type FAQEntry,
  type GatewayMetrics,
  type KnowledgeSource,
  type ProviderAdapter,
  type ProviderGenerationRequest,
} from "smart-ai-gateway-sdk";

const ollamaProvider: ProviderAdapter = new OllamaAdapter({
  endpoint: "http://localhost:11434",
  model: "llama3.3",
  fetch: async () => new Response("{}"),
});

const azureProvider = new AzureOpenAIAdapter({
  endpoint: "https://example.openai.azure.com",
  deployment: "support-chat",
  apiVersion: "2024-10-21",
  credential: {
    type: "bearer",
    async getCredential() { return "test-token"; },
  },
  fetch: async () => new Response("{}"),
});

function createDocumentedGenerationGateway(): SmartAIGateway {
  const source = new FAQSource({
    entries: [{ question: "Where are settings?", answer: "Open the settings page." }],
    embeddingService: {
      async initialize() {},
      async getEmbedding() { return [1, 0]; },
    },
  });
  return new SmartAIGateway({
    sources: [source],
    executionMode: "hybrid",
    providers: [ollamaProvider, azureProvider],
  });
}

async function runDocumentedExample(): Promise<void> {
  const embeddingService = new BrowserEmbeddingService();
  const entries: FAQEntry[] = [
    {
      question: "How do I reset my password?",
      answer: "Use the password reset link on the sign-in page.",
    },
  ];
  const faqSource = new FAQSource({
    entries,
    embeddingService,
  });
  const source: KnowledgeSource = faqSource;
  const gateway = new SmartAIGateway({
    threshold: 0.85,
    sources: [source],
    estimatedLlmCostPerCall: 0.002,
  });

  const result: AskResult = await gateway.ask("How can I change my password?");
  console.log(result.answer, result.source, result.confidence, result.reason);

  const comparison = await gateway.ask("Compare OAuth2 with SAML");
  if (comparison.source === "llm") {
    void comparison.reason;
  }

  const metrics: GatewayMetrics = gateway.getMetrics();
  console.log(metrics.totalQueries, metrics.estimatedCostAvoidance);
}

async function runDocumentedJsonExample(
  embeddingService: EmbeddingService = new BrowserEmbeddingService(),
) {
  const source = new JsonSource({
    records: [
      { product: { name: "Billing" }, owner: { email: "billing@example.com" }, "service.id": "billing-api", answer: "Contact the billing team." },
      { product: { name: "Unknown" }, answer: "" },
    ],
    searchableFields: ["product.name", "owner.email", "service\\.id"],
    answerField: "answer",
    embeddingService,
    invalidRecordPolicy: "skip",
    retainRecord: true,
  });
  const result = await source.search("Who owns billing?");
  return { result, diagnostics: source.getDiagnostics() };
}

async function runDocumentedMarkdownExample() {
  const source = new MarkdownSource({
    documents: [
      {
        id: "architecture",
        reference: "docs/architecture.md",
        metadata: { area: "platform" },
        content: "# Architecture\n\n## Local retrieval\n\nThe gateway searches documentation in the browser before escalating.\n",
      },
    ],
    embeddingService: {
      async initialize() {},
      async getEmbedding() { return [1, 0]; },
    },
  });
  const gateway = new SmartAIGateway({ threshold: 0.85, sources: [source] });
  return gateway.ask("Where does documentation get searched?");
}

describe("README usage example", () => {
  it("constructs the documented browser-local provider without downloading a model", () => {
    const webllm = new WebLLMAdapter({
      model: "SmolLM2-135M-Instruct-q0f16-MLC",
      onProgress: ({ progress }) => { void progress; },
    });
    const gateway = new SmartAIGateway({
      sources: [new FAQSource({
        entries: [{ question: "Where are settings?", answer: "Open the settings page." }],
        embeddingService: new BrowserEmbeddingService(),
      })],
      executionMode: "local-ai",
      providers: [webllm],
    });
    expect(webllm.initialize).toBeTypeOf("function");
    expect(gateway.providers).toContain(webllm);
  });

  it("type-checks the documented provider contract without making a model request", () => {
    expect(ollamaProvider.providerType).toBe("local");
    expect(ollamaProvider.model).toBe("llama3.3");
    expect(azureProvider.providerType).toBe("remote");
    expect(createDocumentedGenerationGateway()).toBeInstanceOf(SmartAIGateway);
  });

  it("type-checks all documented package-root APIs without loading the model", () => {
    expect(runDocumentedExample).toBeTypeOf("function");
  });

  it("runs the documented JSON example with an injected embedding service", async () => {
    const example = await runDocumentedJsonExample({
      async initialize() {},
      async getEmbedding() { return [1, 0]; },
    });
    expect(example.result).toEqual({ answer: "Contact the billing team.", confidence: 1 });
    expect(example.diagnostics).toEqual([{ recordIndex: 1, code: "invalid_answer", path: "answer" }]);
  });

  it("runs the documented Markdown example through the package-root API", async () => {
    const result = await runDocumentedMarkdownExample();
    expect(result).toMatchObject({
      answer: expect.stringContaining("# Architecture"),
      source: "local",
      confidence: 1,
      matchedSource: "MarkdownSource",
    });
  });
});