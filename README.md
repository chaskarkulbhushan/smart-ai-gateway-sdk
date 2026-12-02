# Smart AI Gateway SDK

## Overview

Smart AI Gateway SDK is a browser-first, local-first TypeScript SDK. It searches registered knowledge sources and evaluates their confidence before returning a local answer or an escalation decision.

```text
User Question
    -> SmartAIGateway
    -> Registered Knowledge Sources
    -> Confidence Evaluation
    -> Local Answer OR Escalation Decision
```

The SDK returns escalation decisions but never calls an LLM or sends question text to an LLM provider.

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

Each heading section is indexed with its heading context. A local match returns the original Markdown section as the answer. `ask()` does not return citations; retrieval-context matches include source metadata for applications that need to inspect document provenance. The SDK returns local evidence or an escalation decision and does not generate an answer.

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

The method returns up to `limit` matches from all registered context-capable sources, ordered by confidence. Each match includes evidence, source and document identity, metadata, source-local and context ranks, similarity score, and confidence. `context.diagnostics` summarizes source participation, coverage, and value-free search failures. The result is retrieval evidence, not a generated answer; `ask()` remains unchanged and returns its existing single-result response. Treat evidence and metadata according to the sensitivity of the registered knowledge sources.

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

The endpoint is explicit and must be reachable by the runtime. Ollama requests remain directed to that configured endpoint; the SDK does not redirect local generation to a remote model.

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
    -> Local Answer OR Escalation Decision
```

The Router ignores failed sources, chooses the highest-confidence result, and uses source registration order to break ties. A result equal to the threshold is local. If no source returns a result or the best confidence is below the threshold, the gateway returns an escalation decision.

## AskResult

`AskResult` has these fields:

| Field | Meaning |
| --- | --- |
| `answer` | Local answer, or an empty string when the host should consider escalation. |
| `source` | `"local"` for a local answer or `"llm"` for an escalation decision. |
| `confidence` | Winning source confidence, or `0` when no source returned a result. |
| `matchedSource` | Name of the selected source; omitted for escalation decisions. |
| `reason` | `"Matched local source"`, `"Best result below threshold"`, or `"No local answer found"`. |
| `processingTimeMs` | Time spent by the SDK through its routing decision; excludes any later host LLM request. |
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

## Escalation Does Not Mean LLM Call

`source === "llm"` means **the host application may call its preferred LLM provider**. It is not a generated answer and is not confirmation that a provider request occurred.

The gateway does not call OpenAI, Azure OpenAI, or Copilot, and does not perform an HTTP request or `fetch()` for LLM escalation. The default Transformers.js runtime may fetch model/runtime assets if they are not cached; that separate setup traffic does not contain FAQ or question text.

## Metrics

Read a frozen metrics snapshot with:

```ts
const metrics = gateway.getMetrics();
console.log(metrics.localHitRate, metrics.estimatedCostAvoidance);
```

| Metric | Meaning |
| --- | --- |
| `totalQueries` | Number of completed local or escalation decisions. |
| `localAnswers` | Number of queries answered locally. |
| `llmFallbacks` | Number of escalation decisions, not observed provider calls. |
| `localHitRate` | Local answers divided by total queries, as a percentage. |
| `llmEscalationRate` | Escalation decisions divided by total queries, as a percentage. |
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

The estimate can help a host application report local-resolution impact. It is not a billing record: the SDK does not observe whether an escalated request was sent or what a provider charged.

## Cost Avoidance

`estimatedLlmCostPerCall` defaults to `0`. Set it to the host's own estimated cost per request:

```ts
const gateway = new SmartAIGateway({
  threshold: 0.85,
  sources: [faqSource],
  estimatedLlmCostPerCall: 0.002,
});
```

Each local answer adds this estimate to `estimatedCostAvoidance`. Escalation decisions do not add to avoided cost.

## Browser Support

The current browser support target is current evergreen Chrome, Edge, Firefox, and Safari. Transformers.js currently uses the WebAssembly backend in browsers. WebGPU is a future runtime capability; it is not enabled by the installed Transformers.js version. Cross-browser smoke verification is tracked separately.

## Architecture

```text
Application
    -> SmartAIGateway
    -> Router
    -> KnowledgeSource[]
    -> FAQSource
    -> BrowserEmbeddingService
```

## Development

```sh
npm install
npm test
npm run build
```