# Smart AI Gateway SDK

## Overview

Smart AI Gateway SDK is a browser-first, local-first TypeScript SDK. It searches registered knowledge sources and evaluates their confidence before returning a local answer, an opt-in generated answer, or an escalation decision.

```text
User Question
    -> SmartAIGateway
    -> Registered Knowledge Sources
    -> Confidence Evaluation
    -> Local Answer OR Optional Provider Generation OR Escalation Decision
```

  The default `retrieval-only` mode never calls a generation provider. Applications can opt into `local-ai` or `hybrid` mode and explicitly configure providers.

## Installation

```sh
npm install smart-ai-gateway-sdk
```

## Quick Start

```ts
import {
  BrowserEmbeddingService,
  FAQSource,
  SmartAIGateway,
} from "smart-ai-gateway-sdk";

const embeddingService = new BrowserEmbeddingService();
const faqSource = new FAQSource({
  entries: [
    {
      question: "How do I reset my password?",
      answer: "Use the password reset link on the sign-in page.",
    },
  ],
  embeddingService,
});

const gateway = new SmartAIGateway({
  threshold: 0.85,
  sources: [faqSource],
  estimatedLlmCostPerCall: 0.002,
});

const result = await gateway.ask("How can I change my password?");
console.log(result.answer);

if (result.source === "llm") {
  console.log("Host application may escalate:", result.reason);
}
```

`ask()` initializes the gateway and its sources automatically. Local matching stays in the browser. The default embedding runtime may download uncached model and runtime assets the first time embeddings are requested; question and FAQ content are not sent to an LLM provider.

## JSON Records

```ts
import { BrowserEmbeddingService, JsonSource } from "smart-ai-gateway-sdk";

const embeddingService = new BrowserEmbeddingService();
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
console.log(result?.answer, result?.confidence);
console.log(source.getDiagnostics());
```

Field paths use dots for nested object keys. Escape a literal dot with `\.` or a literal backslash with `\\` (double the backslash again in a TypeScript string). Searchable leaves must be strings, finite numbers, or booleans; missing, null, and blank strings are omitted. Array traversal and array or object search values are not supported. The answer path must resolve to a non-blank string.

Invalid records fail construction by default. `invalidRecordPolicy: "skip"` indexes valid records and exposes value-free diagnostics with original record indices through `getDiagnostics()`; inspect them to detect incomplete datasets. Embedding failures still fail initialization atomically. `retainRecord: true` keeps an immutable full-record snapshot internally, increasing memory use and retaining unselected sensitive fields; `retrieveContext()` currently returns only the configured answer and record-index metadata, not that retained record. Retention does not change gateway answers or send the complete record for embedding and defaults to false.

Supplying `embeddingService` is optional: the SDK otherwise uses its default browser service. A custom service controls its own data handling and may transmit the selected search text and queries, so choose one appropriate for the data.

## Markdown Documents

```ts
import {
  BrowserEmbeddingService,
  MarkdownSource,
  SmartAIGateway,
} from "smart-ai-gateway-sdk";

const markdownSource = new MarkdownSource({
  documents: [
    {
      id: "architecture",
      reference: "docs/architecture.md",
      metadata: { area: "platform" },
      content: `# Architecture

## Local retrieval

The gateway searches documentation in the browser before escalating.
`,
    },
  ],
  embeddingService: new BrowserEmbeddingService(),
});

const gateway = new SmartAIGateway({
  threshold: 0.85,
  sources: [markdownSource],
});

const result = await gateway.ask("Where does documentation get searched?");
console.log(result.answer, result.matchedSource);
```

Each heading section is indexed with its heading context. A local match returns the original Markdown section as the answer. Retrieval-context matches include source metadata for applications that need to inspect document provenance. With the default retrieval-only configuration, `ask()` returns local evidence or an escalation decision without generating an answer.

## Multi-source Retrieval Context

Use `retrieveContext(query, limit)` when the application needs ranked evidence from more than the single best source result:

```ts
const context = await gateway.retrieveContext(
  "Where does documentation get searched?",
  5,
);

for (const match of context.matches) {
  console.log(match.sourceName, match.confidence, match.evidence);
}
```

The method returns up to `limit` matches from all registered context-capable sources, ordered by confidence. Each match includes evidence, source and document identity, metadata, source-local and context ranks, similarity score, and confidence. `context.diagnostics` summarizes source participation, coverage, and value-free search failures. The result is retrieval evidence, not a generated answer. `ask()` returns its existing single-result response, with optional generation metadata when generation is enabled. Treat evidence and metadata according to the sensitivity of the registered knowledge sources.

## Provider Generation Contract

Provider adapters implement the public `ProviderAdapter` contract. The gateway supplies a query, readonly evidence ordered by context rank, provenance references, and per-request execution settings. Adapters consume only this packaged request; they do not receive source instances or retrieval internals and do not perform retrieval.

```ts
import type {
  ProviderAdapter,
  ProviderGenerationRequest,
} from "smart-ai-gateway-sdk";

const ollamaProvider: ProviderAdapter = {
  provider: "ollama",
  providerType: "local",
  model: "llama3.3",
  metadata: { endpoint: "http://localhost:11434" },
  async generate(request: ProviderGenerationRequest) {
    return {
      answer: "Generated answer",
      provider: "ollama",
      providerType: "local",
      model: "llama3.3",
      evidenceReferences: request.evidence.map(({ reference }) => reference),
    };
  },
};
```

Provider credentials and endpoint configuration belong to the adapter's runtime configuration, not request metadata. Do not retain or expose credentials in provider metadata, errors, or provenance. Generated-answer metadata may identify the provider, its `local` or `remote` type, and the selected model when available; these fields are additive to `AskResult`. Generated confidence remains the strongest supporting retrieval confidence, not a model-reported probability. Provenance identifies evidence supplied to the model and does not guarantee that every generated claim is supported by it.

## WebLLM Adapter

Run a supported WebLLM model in the browser without Ollama or an inference backend. Choose a model ID from the [WebLLM model list](https://webllm.mlc.ai/models/) and check its license and device memory requirements. The following small example model trades answer quality for lower resource use:

```ts
import { BrowserEmbeddingService, FAQSource, SmartAIGateway, WebLLMAdapter } from "smart-ai-gateway-sdk";

const webllm = new WebLLMAdapter({
  model: "SmolLM2-135M-Instruct-q0f16-MLC",
  onProgress: ({ progress }) => console.log(`Model loading: ${Math.round(progress * 100)}%`),
});
await webllm.initialize();
const gateway = new SmartAIGateway({
  sources: [new FAQSource({
    entries: [{ question: "Where are settings?", answer: "Open the settings page." }],
    embeddingService: new BrowserEmbeddingService(),
  })],
  executionMode: "local-ai",
  providers: [webllm],
});
const result = await gateway.ask("Where are the account preferences?");
console.log(result.answer, result.generation?.outcome);
```

The gateway uses the provider only when no local answer meets the threshold and retrieval returns evidence. Use a WebGPU-capable browser in a secure context (HTTPS or localhost); WebGPU availability does not guarantee enough GPU memory for a model. Initialization fails clearly if the browser, device, model, or assets are unavailable. Imports and construction do not start a download. `initialize()` warms the model explicitly; generation also loads it lazily. First-time downloads can exceed the gateway's default 30-second provider timeout, so initialize before `ask()` or configure a longer `generation.timeoutMs`.

WebLLM may download model weights, configuration, tokenizer, and WebAssembly runtime assets from third-party hosts such as Hugging Face and the WebLLM model library host. Allow the relevant hosts and WebAssembly in the application's CSP and CORS policy. Browser cache and storage quota, eviction, and network availability affect subsequent loads; offline operation is not guaranteed. Asset requests expose ordinary network metadata but do not include queries or retrieved evidence.

Inference runs locally and does not send the query, evidence, or generated answer to an inference service. In `local-ai`, failure can fall back only to another configured local provider or escalation. In `hybrid`, a separately configured remote provider may receive the query and evidence after local failure. Cancellation rejects the request promptly, but GPU work or model downloads may continue in the background. Generated text can still be incorrect or influenced by untrusted evidence; provenance is not proof of factual grounding.

For an opt-in real GPU smoke test, run `npx vite --host 127.0.0.1`, then open `http://127.0.0.1:5173/scripts/webllm-gpu-smoke.html` in a WebGPU-capable browser. It downloads the example model if needed, runs two initializations and grounded gateway requests, and reports progress, environment, timings, and failures. Add `?model=<WebLLM-model-id>` to select another prebuilt model. Cache use depends on browser policy; resource counts alone do not prove a cache hit.

## Ollama Adapter

Configure Ollama with its local endpoint and model, then select `local-ai`. This mode only considers adapters classified as local and never falls back to a hosted provider.

```ts
import {
  BrowserEmbeddingService,
  FAQSource,
  OllamaAdapter,
  SmartAIGateway,
} from "smart-ai-gateway-sdk";

const ollama = new OllamaAdapter({
  endpoint: "http://localhost:11434",
  model: "llama3.3",
});
const gateway = new SmartAIGateway({
  sources: [new FAQSource({
    entries: [{ question: "Where are settings?", answer: "Open the settings page." }],
    embeddingService: new BrowserEmbeddingService(),
  })],
  executionMode: "local-ai",
  providers: [ollama],
});
```

The endpoint is explicit and must be reachable by the runtime. The adapter is classified as local, but the SDK does not enforce a loopback endpoint: configure a trusted local URL if queries and evidence must remain on the device. Standard `fetch` redirect behavior also applies.

## Azure OpenAI Adapter

Azure OpenAI is a remote provider and is eligible only in `hybrid` mode. Configure its HTTPS endpoint, deployment, API version, and a runtime credential callback. The SDK does not persist the returned credential or include it in provider metadata, errors, or provenance.

```ts
import {
  AzureOpenAIAdapter,
  SmartAIGateway,
} from "smart-ai-gateway-sdk";

declare const hostTokenProvider: {
  getAccessToken(): Promise<string>;
};

const azure = new AzureOpenAIAdapter({
  endpoint: "https://your-resource.openai.azure.com",
  deployment: "support-chat",
  apiVersion: "2024-10-21",
  credential: {
    type: "bearer",
    getCredential: () => hostTokenProvider.getAccessToken(),
  },
});

const gateway = new SmartAIGateway({
  sources: [faqSource],
  executionMode: "hybrid",
  providers: [ollama, azure],
});
```

The host must supply `hostTokenProvider` from its trusted authentication flow. Browser applications should use short-lived credentials or a trusted backend; a long-lived API key embedded in browser code is not protected by this SDK.

## How Routing Works

```text
Question
    -> Knowledge Sources (queried in parallel)
    -> Best Successful Result
    -> Threshold Evaluation
  -> Local Answer OR Retrieval Context
  -> Eligible Provider OR Escalation Decision
```

The Router ignores failed sources, chooses the highest-confidence result, and uses source registration order to break ties. A result equal to the threshold is local. Otherwise, `retrieval-only` returns an escalation decision. In `local-ai` or `hybrid`, the gateway collects up to five evidence matches and attempts eligible configured providers only when evidence is available. `local-ai` attempts local providers only; `hybrid` attempts local providers before explicitly configured remote providers. If none succeeds, the gateway returns an escalation decision.

Optional `generation` settings apply to provider attempts: `timeoutMs` defaults to 30,000 milliseconds and must be positive, `temperature` must be between 0 and 2, and `maxTokens` must be a positive integer. The timeout applies to each provider attempt, including lazy model initialization.

## AskResult

`AskResult` has these fields:

| Field | Meaning |
| --- | --- |
| `answer` | Local or generated answer, or an empty string for an escalation decision. |
| `source` | `"local"` for a local source answer; `"llm"` for a generated answer or escalation decision. |
| `confidence` | Winning source confidence for local answers and escalations, or `0` when no source returned a result; for generated answers, the strongest supplied retrieval confidence. |
| `matchedSource` | Name of the selected source for local answers; omitted for generated answers and escalations. |
| `reason` | `"Matched local source"`, `"Generated answer"`, `"Best result below threshold"`, or `"No local answer found"`. |
| `processingTimeMs` | Time spent by the SDK, including provider attempts when enabled; excludes any later host LLM request. |
| `generation` | Optional additive metadata for an opted-in generated answer or generation attempt; does not change the required fields or retrieval-based confidence. |

Local answer:

```json
{
  "answer": "Use the password reset link on the sign-in page.",
  "source": "local",
  "confidence": 0.94,
  "matchedSource": "FAQSource",
  "reason": "Matched local source",
  "processingTimeMs": 4.2
}
```

Escalation decision:

```json
{
  "answer": "",
  "source": "llm",
  "confidence": 0.31,
  "reason": "Best result below threshold",
  "processingTimeMs": 3.1
}
```

## Generation And Escalation

`source === "llm"` alone does not say whether generation succeeded. Check `generation?.outcome === "success"` for a generated answer; otherwise the empty answer is an escalation decision that the host may handle. In opted-in modes, `generation` also records whether generation was attempted and the provider outcomes.

In `retrieval-only` mode the gateway never calls a generation provider. In `local-ai` it calls only configured local providers, which can include a configured Ollama endpoint or in-browser WebLLM. In `hybrid`, a configured Azure OpenAI or other remote provider may receive the query and evidence after local providers fail. Embedding and WebLLM runtimes may separately fetch uncached model assets; custom embedding services control their own data handling.

## Metrics

Read a frozen metrics snapshot with:

```ts
const metrics = gateway.getMetrics();
console.log(metrics.localHitRate, metrics.estimatedCostAvoidance);
```

| Metric | Meaning |
| --- | --- |
| `totalQueries` | Number of completed queries, including generated answers and escalations. |
| `localAnswers` | Number of queries answered locally. |
| `llmFallbacks` | Number of results with `source: "llm"`, including generated answers and escalations; not a provider-call count. |
| `localHitRate` | Local answers divided by total queries, as a percentage. |
| `llmEscalationRate` | Results with `source: "llm"` divided by total queries, as a percentage. |
| `estimatedLlmCallsAvoided` | Count of local answers, treated as estimated avoided calls. |
| `averageResponseTime` | Average SDK processing time in milliseconds. |
| `estimatedCostAvoidance` | Estimated avoided calls multiplied by the configured per-call estimate. |

Example snapshot after 100 decisions:

```ts
{
  totalQueries: 100,
  localAnswers: 82,
  llmFallbacks: 18,
  localHitRate: 82,
  llmEscalationRate: 18,
  estimatedLlmCallsAvoided: 82,
  averageResponseTime: 35.4,
  estimatedCostAvoidance: 0.164
}
```

The estimate can help a host application report local-resolution impact. It is not a billing record and does not count provider attempts or actual provider charges.

## Cost Avoidance

`estimatedLlmCostPerCall` defaults to `0`. Set it to the host's own estimated cost per request:

```ts
const gateway = new SmartAIGateway({
  threshold: 0.85,
  sources: [faqSource],
  estimatedLlmCostPerCall: 0.002,
});
```

Each local source answer adds this estimate to `estimatedCostAvoidance`. Generated answers and escalation decisions do not add to avoided cost.

## Browser Support

The browser support target for retrieval is current evergreen Chrome, Edge, Firefox, and Safari. The installed Transformers.js embedding runtime uses WebAssembly in browsers. WebLLM generation separately requires WebGPU, a compatible device, and a secure context; availability varies by browser and device. Cross-browser smoke verification is tracked separately.

## Architecture

```text
Application
  -> SmartAIGateway -> Router -> KnowledgeSource[] -> EmbeddingService
            -> RetrievalContext -> ProviderAdapter (optional)
```

## Development

```sh
npm install
npm test
npm run build
```