# Tasks

## 1. Runtime And Public API

- [x] 1.1 Add a compatible `@mlc-ai/web-llm` dependency and deferred runtime boundary; verify installation, browser bundling, and package imports without browser GPU globals.
- [x] 1.2 Add and export the local `WebLLMAdapter`, explicit exact model and progress options, and readonly identity metadata; test blank/unsupported model validation, construction without downloads, exact model identity, and public TypeScript imports.

## 2. Capability And Initialization

- [x] 2.1 Detect missing, denied, or null WebGPU adapters before model download and report actionable failures; verify with mocked browser capability tests.
- [x] 2.2 Implement explicit and lazy initialization with a shared in-flight load, ready-engine reuse, sanitized progress, and retry after failure; test concurrent callers, callback exceptions, model registry validation, and failed-load retry.
- [x] 2.3 Document supported model selection, WebGPU and secure-context prerequisites, asset hosts, browser cache limitations, progress, and explicit warmup; verify the example uses the exported API and does not require Ollama or an inference backend.

## 3. Grounded Generation And Cancellation

- [x] 3.1 Format the query and ordered referenced evidence with a grounding instruction, map temperature and token limits, and normalize valid WebLLM responses; test input order, setting propagation, identity, model, and invalid or blank responses.
- [x] 3.2 Serialize per-adapter generation, isolate each request, and handle aborts before loading, during shared initialization, while queued, and during inference; test prompt rejection, late-result suppression, shared-load survival, and no cross-request context leakage.
- [x] 3.3 Document local inference privacy, third-party model downloads, timeout/warmup behavior, and explicitly configured hybrid remote fallback; verify the documentation distinguishes asset traffic from query and evidence transmission.

## 4. Gateway And Package Verification

- [x] 4.1 Add gateway integration tests using real retrieval-context packaging and a mocked WebLLM runtime; verify local-ai eligibility, provenance and model metadata, threshold and empty-context short circuits, timeout, failure fallback, and unchanged retrieval-only behavior.
- [x] 4.2 Run the existing test suite, explicit ESM and CJS package-consumer checks, and a browser bundle check including the public adapter export; verify imports without WebGPU do not initialize the runtime.
- [x] 4.3 Provide and run an opt-in real-browser WebGPU smoke check with a supported small model, covering progress, local grounded generation, and a repeat load; record browser, GPU, model, cache/network conditions, and any environment limitation rather than treating mocks as hardware proof.

	Smoke result (2026-12-04): Windows, VS Code integrated browser (Electron 43.8.6, Chromium 150), Intel Arc Pro 140T (WebGPU reports intel/xe-lpg), secure localhost, online, `SmolLM2-135M-Instruct-q0f16-MLC`. First observed run initialized in 69.2s with 19 progress events; repeat initialized in 1.3s with 11 events. Both returned the expected grounded answer and evidence reference. A subsequent stricter rerun passed with 11 progress events each. Browser-managed cache state and cross-origin transfer sizes were not independently verified; no offline claim is made.

- [ ] 4.4 Add controlled cache behavior tests covering a first asset load, reuse when the runtime reports cached assets on a fresh adapter initialization, and clear failure when required assets are unavailable; verify the test does not claim persistence after browser eviction or offline readiness.
- [ ] 4.5 Verify browser compatibility behavior across the declared evergreen browser matrix (Chrome, Edge, Firefox, and Safari): confirm WebGPU-capable configurations can reach initialization where supported and unsupported/API-denied configurations fail clearly without another backend; record browser, version, OS, and GPU limitations.

## Workflow follow-up

- Sync or archive the completed `provider-adapters` change before syncing this change, then merge this additive delta into its `provider-generation` spec without replacing the existing requirements.