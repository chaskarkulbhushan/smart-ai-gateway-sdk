# Design

## Context

See proposal.md and the provider-generation delta for scope and requirements. `SmartAIGateway.ask()` routes qualifying local answers first, packages ranked `RetrievalContext` into `ProviderGenerationRequest`, and passes an abort signal under a per-provider timeout (30 seconds by default). Providers are attempted sequentially by locality; generation requires non-empty evidence. Gateway initialization initializes sources, not providers.

The provider-generation baseline is in the completed but unsynced `provider-adapters` change. Sync or archive that baseline before this change is synced, preserving both sets of requirements.

## Goals / Non-Goals

**Goals:**
- Fit browser-local inference into the existing provider contract and gateway policies without altering source or gateway APIs.
- Make expensive initialization observable, reusable, and independent of a single generation caller's timeout.
- Preserve existing browser and Node import, ESM, CJS, and TypeScript consumer compatibility.

**Non-Goals:**
- CPU fallback, a Transformers.js provider, remote inference, streaming, workers, automatic model switching, and model management UI.
- Verifying that every answer claim is entailed by the evidence, or changing the meaning of retrieval confidence and provenance.
- Guaranteeing uninterrupted offline operation or a particular download size, performance, browser, GPU, or model lifetime.

## Decisions

### Runtime evaluation and selection

The decision is based on the SDK's required browser-local, retrieval-grounded chat provider, not a general claim that one runtime is faster or produces better answers. This is a qualitative comparison of the official documentation and package state reviewed for this change; no same-device bundle, latency, or answer-quality benchmark was run.

| Dimension | WebLLM (`@mlc-ai/web-llm`) | Transformers.js generation pipeline (`@huggingface/transformers`) |
|---|---|---|
| Browser compatibility | Browser LLM runtime requiring WebGPU, a compatible device, and a secure context; practical support varies by browser, OS, and GPU. | Browser inference with ONNX Runtime Web; WebAssembly/CPU can broaden availability, while WebGPU is an optional execution device and remains browser-dependent. |
| WebGPU | Core execution requirement for this browser runtime; the adapter must detect API and adapter availability before loading. | Supported through a pipeline device option; the library also offers non-WebGPU execution, which this provider's contract would not silently use. |
| TypeScript | TypeScript project with package type declarations and a typed engine/chat API. | TypeScript project with package type declarations and typed pipeline/model APIs. |
| Model support | Prebuilt MLC-compiled model IDs plus custom models compiled and configured in MLC format; requested families are available only when an exact compatible ID is registered. | ONNX-exported models supported by the library's model/task registry; Hugging Face model breadth is larger overall, but only compatible ONNX artifacts and generation architectures can run. |
| Package and download size | Adds a dedicated LLM runtime with WebAssembly/model-library assets; model weights dominate first-run transfer. | Adds a broad multi-task pipeline runtime plus ONNX Runtime assets; model weights and selected ONNX artifacts dominate first-run transfer. |
| Size measurement | No comparable SDK production-bundle measurement is available; dynamic import and the existing browser bundle checks must verify what consumers actually ship. | Same limitation; installed package size is not equivalent to a tree-shaken browser bundle. Do not publish a numeric size comparison without measuring both with identical build settings. |
| Initialization lifecycle | `CreateMLCEngine` asynchronously creates and loads a selected model and accepts an initialization progress callback; subsequent chat uses the ready engine. | `pipeline(task, model, options)` asynchronously loads the selected task/model and returns a callable pipeline; progress and device configuration use Transformers.js loading options. |
| Caching | Browser cache is the default in current runtime documentation, with other browser storage backends available; storage can be evicted or constrained. | Browser model downloads are cached by default and cache/model paths are configurable; browser storage can be evicted or constrained. |
| Generation API | OpenAI-compatible chat-completions messages map directly to the gateway's grounded system/user message pair and generation options. | Text-generation pipelines accept text or chat messages and generation settings, but normalize output through task-specific pipeline results. |
| Maintenance | Active upstream repository and releases at evaluation time; the project must still pin/test a compatible version and track API/model changes. | Active upstream repository and releases at evaluation time; it has a broad task surface and likewise requires version and model compatibility checks. The SDK's existing `@xenova/transformers` 2.x embedding dependency is not the current `@huggingface/transformers` generation API and does not establish compatibility. |
| Adapter complexity | Lower for this scope: chat-native API, fixed explicit model ID, progress callback, and a single WebGPU path. | Higher for this scope: choose and validate task/model combinations, normalize pipeline outputs, configure ONNX/WebGPU, and avoid accidentally expanding into CPU fallback or unrelated pipeline capabilities. |

**Decision:** use WebLLM. Its dedicated chat engine, exact prebuilt model registry, browser-oriented initialization progress, and direct WebGPU execution best match a local-ai provider with no backend. The trade-off is WebGPU-only operation and the narrower MLC model set. Model families such as SmolLM2, Qwen2, Phi-3 Mini, TinyLlama, and Gemma are examples for configuration only when the exact requested variant exists in the selected WebLLM runtime; they are not aliases or a promise that every family/variant is supported. Unsupported IDs fail rather than switching models. Transformers.js remains a reasonable alternative for a future, separately scoped provider, not a fallback hidden inside this one.

References: [WebLLM README and API](https://github.com/mlc-ai/web-llm), [WebLLM package](https://www.npmjs.com/package/@mlc-ai/web-llm), [Transformers.js pipeline API](https://huggingface.co/docs/transformers.js/en/pipelines), [Transformers.js WebGPU guide](https://huggingface.co/docs/transformers.js/en/guides/webgpu), and [Transformers.js package](https://www.npmjs.com/package/@huggingface/transformers).

### Explicit adapter configuration and deferred initialization

Expose `WebLLMAdapter` and its option/progress types from the existing package entry point. Require a non-empty exact WebLLM model ID and accept an optional initialization progress callback. Validate the string in the constructor, but resolve model support during initialization using the selected runtime's model registry. Keep model identity fixed per adapter instance; applications select another model by creating another adapter. Treat requested family names (including SmolLM2, Qwen2, Phi-3 Mini, TinyLlama, and Gemma) as examples, not as aliases for a runtime-specific ID.

Do not access browser GPU globals, download assets, or create an engine during module import or construction. Dynamically load the browser runtime only on explicit `initialize()` or eligible `generate()`, and verify that it remains bundleable for browser, ESM and CJS consumers. Detect `navigator.gpu` and await `requestAdapter()` before engine setup; reject absent, denied, or null adapters with a sanitized actionable error. Capability detection is not a guarantee of sufficient GPU memory or successful model loading; runtime failures remain provider failures. No transparent remote or CPU fallback is introduced.

### Shared, retryable lifecycle

Each adapter owns one in-flight initialization promise and one ready engine. Explicit `initialize()` lets a host show progress and warm the model outside the gateway's timeout; `generate()` lazily calls the same initializer. On failure clear the in-flight promise, discard partial engine state, and permit retry. Repeated successful calls reuse the engine. Forward useful, sanitized progress information without query or evidence; callback exceptions must not poison initialization.

WebLLM handles its own asset caching; current runtime documentation describes the browser Cache API as its default and offers other browser storage backends. Browser eviction, quotas, private browsing, network, model repository access, and any required runtime assets affect whether loading works offline; document these limitations instead of treating caching as a guarantee. Tests can verify runtime cache reuse behavior in controlled browser fixtures, but cannot guarantee persistence after browser eviction. Model downloads may contact third-party asset hosts and disclose normal network metadata, but never include the query or evidence in asset requests. Use only a vetted runtime/model asset configuration, and document CSP, CORS, model licensing and secure-context/WebGPU prerequisites.

### Generation, queueing, and cancellation

Use the existing provider request, not `RetrievalContext` itself. Compose a system instruction to answer only from evidence and admit insufficiency, plus a user message containing the query and all evidence in `contextRank` order with references. Map `temperature` and `maxTokens` to supported WebLLM completion options. Validate the returned text and normalize provider identity and model; do not invent citations. Existing gateway metadata records supplied evidence references, which does not establish claim-level support.

Serialize inference per adapter and send a fresh message list for every request. Guard queue entry, post-initialization, and result publication with the request's `AbortSignal`. A caller abort rejects promptly even when waiting for a shared load or queued work; it does not cancel shared initialization. For an active call, use WebLLM interruption only if its API can safely target the active generation; otherwise discard its late result. In either case keep the engine queue occupied until the underlying generation actually settles, then reset or otherwise isolate runtime state before serving the next request. This prevents a timeout or late completion from contaminating a later request. Clean up abort listeners; do not promise immediate GPU or network cancellation.

The existing gateway owns timeout and fallback. First-load lazy generation may exceed its 30-second default; recommend explicit initialization before `ask()` or an appropriately larger configured generation timeout. Timeout and cancellation reject the individual request and suppress late results without canceling a shared initialization or allowing request data to leak into later generation. In `local-ai`, failed WebGPU or model initialization falls through only to other configured local providers or escalation. Hybrid may fall back to an explicitly configured remote provider under existing policy, which can transmit the query and evidence; clearly document that distinction. PromptBuilder may be considered only as a future extension point; it is not part of this change.

### Test with an injectable runtime boundary

Use a narrow internal runtime loader/factory boundary or module mocks to exercise capability detection, loading, progress, generation, isolation and failure without downloading a model or requiring GPU in unit tests. Test gateway integration using mocked runtime and real packaged retrieval context. Add browser bundling and ESM/CJS package-consumer checks, controlled cache reuse behavior tests, and an opt-in real-browser WebGPU smoke test with a small supported model. Validate WebGPU-present and WebGPU-unavailable behavior across the declared browser support matrix; never treat mocked tests or a single-browser smoke run as proof of cross-browser support, real-device compatibility, or offline cache persistence.

## Risks / Trade-offs

- WebGPU/browser support and device memory vary -> fail clearly before loading when possible; cover null adapters, initialization failures, and gateway fallback.
- Runtime model registries and browser support evolve -> validate exact model IDs against the installed runtime and maintain a cross-browser compatibility matrix instead of promising family-wide support.
- First load can be large and slow -> expose progress and warmup; document timeout and storage implications.
- Runtime package and model asset sizes vary by version and model -> keep the runtime import deferred and measure production bundles under a repeatable build before making size claims.
- Aborted inference may continue consuming GPU -> isolate queued work until it settles and disclose best-effort interruption.
- A local model can hallucinate or obey malicious evidence -> treat evidence as untrusted, use grounding instructions, preserve honest provenance, and do not claim prompt instructions guarantee safety.
- A new runtime can affect bundle size or Node imports -> defer initialization and verify both package formats and browser bundling.
- Cached assets can be evicted or third-party hosts unavailable -> report actionable failures and avoid promising offline availability.

## Migration Plan

1. Establish the provider-generation baseline by syncing or archiving `provider-adapters` before this delta is synced.
2. Add the dependency and adapter as opt-in exports, then cover lifecycle, request behavior, integration, and packaging without changing default mode.
3. Document model selection, first-load progress, privacy, browser prerequisites, warmup, and fallback. Validate with mocks and an opt-in real WebGPU browser smoke test.
4. Roll back by removing adapter registration from consumer configuration; existing retrieval-only and other provider behavior requires no migration.