# Spec Delta

## Purpose

Defines opt-in, retrieval-grounded generation using provider-neutral adapters, including a browser-local generation provider.

## ADDED Requirements

### Requirement: Browser-local provider integration
The SDK MUST expose a browser-first generation adapter implementing the existing `ProviderAdapter` contract with stable provider identity `webllm`, provider type `local`, the configured model identifier, and readonly metadata. It MUST be eligible under existing `local-ai` and `hybrid` policies without requiring an Ollama service or a generation backend. Importing the SDK and constructing the adapter MUST NOT require WebGPU or start model loading.

#### Scenario: Generate in local-ai mode
- **GIVEN** a gateway configured with the browser-local adapter in `local-ai` mode and eligible non-empty retrieval evidence
- **WHEN** generation succeeds
- **THEN** the gateway returns the generated LLM answer with the local provider identity, model, and supplied evidence provenance

#### Scenario: Preserve default routing
- **GIVEN** the adapter is registered in the default `retrieval-only` mode or a local result meets the threshold
- **WHEN** the gateway answers a question
- **THEN** the adapter is not initialized or invoked for that answer

#### Scenario: Import without a browser GPU
- **GIVEN** a package consumer has no browser WebGPU globals
- **WHEN** the consumer imports the SDK or constructs the adapter with valid options
- **THEN** neither operation fails because WebGPU is unavailable or downloads a model

### Requirement: WebGPU capability and model selection
The adapter MUST require an explicit, non-empty exact model identifier supported by its configured WebLLM runtime and detect WebGPU availability, including obtaining a usable GPU adapter, before model initialization. Unsupported environments, unavailable devices, unsupported models, and initialization failures MUST be reported as actionable provider failures without silently switching models, invoking another provider, or requiring Ollama.

#### Scenario: WebGPU is unavailable
- **GIVEN** WebGPU is absent, access fails, or no GPU adapter is returned
- **WHEN** initialization is requested
- **THEN** initialization fails with an actionable error before starting a model download

#### Scenario: Browser does not support WebGPU
- **GIVEN** the application runs in a browser or browser context without a usable WebGPU adapter
- **WHEN** explicit or lazy initialization is requested
- **THEN** the provider reports that WebGPU is unavailable and does not attempt another execution backend

#### Scenario: Select a model
- **GIVEN** an application configures a supported model identifier
- **WHEN** initialization succeeds
- **THEN** subsequent generation uses that model and reports its identifier

#### Scenario: Report the selected model identity
- **GIVEN** an application configures an exact supported WebLLM model ID, including an available variant from a family such as SmolLM2, Qwen2, Phi-3 Mini, TinyLlama, or Gemma
- **WHEN** generation succeeds
- **THEN** the result reports that exact configured model ID and does not substitute a family alias

#### Scenario: Model is invalid or unsupported
- **GIVEN** a model identifier is blank or not supported by the runtime
- **WHEN** the adapter is configured or initialized
- **THEN** it fails clearly without substituting a different model

#### Scenario: Requested model family has no supported runtime ID
- **GIVEN** an application requests a family name or variant that is not an exact ID in the configured runtime's supported model registry
- **WHEN** initialization validates the model
- **THEN** initialization fails with an unsupported-model error and does not choose a similar model

### Requirement: Model initialization lifecycle
The adapter MUST provide explicit asynchronous initialization and support lazy initialization on generation. Concurrent initialization calls for the same adapter MUST share one in-flight load; a successful load MUST be reused, and a failed load MUST leave the adapter retryable. The application MUST be able to observe initialization progress without receiving query or evidence content in progress events.

#### Scenario: Explicit initialization with progress
- **GIVEN** a compatible browser and a configured model whose assets are not cached
- **WHEN** an application explicitly initializes the adapter
- **THEN** it can observe download and initialization progress and initialization resolves only when the model is ready

#### Scenario: Concurrent initialization
- **GIVEN** initialization is in progress
- **WHEN** multiple callers initialize or request generation
- **THEN** they share the same model load and do not start duplicate loads for that adapter

#### Scenario: Retry after a failed load
- **GIVEN** a model download or initialization failed
- **WHEN** initialization is requested again after the cause is resolved
- **THEN** the adapter starts a new attempt and can become ready

#### Scenario: Cached model assets
- **GIVEN** required model assets are cached and available to the runtime
- **WHEN** the adapter initializes again
- **THEN** it reuses available cached assets according to the browser and runtime cache policy without requiring an inference backend

#### Scenario: Cache is evicted or unavailable
- **GIVEN** the browser has evicted cached model assets, storage is unavailable, or the runtime cannot read its cache
- **WHEN** initialization needs those assets
- **THEN** the provider reports the resulting load or download failure and does not promise permanent availability or offline operation

#### Scenario: First initialization requires network access
- **GIVEN** required model assets are not cached and the browser has no network access
- **WHEN** initialization is requested
- **THEN** initialization fails clearly unless all required assets are already locally available, and no query or evidence is sent to obtain model assets

### Requirement: Grounded browser generation
The adapter MUST generate from the request query and ordered packaged evidence, instruct the model to answer from that evidence and acknowledge insufficiency, and return a non-empty normalized answer with provider and model identity. It MUST NOT perform retrieval.

#### Scenario: Preserve evidence in the prompt
- **GIVEN** a generation request contains ranked evidence and references
- **WHEN** the adapter invokes local inference
- **THEN** the prompt contains the query and evidence in request order with their references and a grounding instruction

#### Scenario: Invalid generation result
- **GIVEN** the local runtime fails or returns missing, non-text, or blank answer content
- **WHEN** generation completes
- **THEN** the adapter rejects rather than reporting a successful answer

#### Scenario: Generation is requested without evidence
- **GIVEN** retrieval produces no packaged evidence
- **WHEN** the gateway considers provider generation
- **THEN** it does not invoke or initialize the adapter and does not generate an unsupported answer

### Requirement: Browser-local inference privacy
The adapter MUST NOT transmit query text, evidence, or generated answers to a remote service. Downloading model assets is permitted and MUST be documented separately from inference privacy; offline readiness MUST NOT be promised when assets or required runtime resources are unavailable.

#### Scenario: Network use during initialization
- **GIVEN** model assets need downloading
- **WHEN** the adapter initializes and subsequently generates an answer
- **THEN** asset requests may use the network, but query, evidence, and generated text are not sent to an inference service

### Requirement: Request cancellation and isolation
The adapter MUST honor an already-aborted request without starting inference and MUST reject an in-flight request promptly when its signal aborts. A canceled or timed-out request MUST NOT return a late answer, contaminate another request, or cancel shared model initialization needed by other callers. The adapter MUST prevent overlapping requests from corrupting engine state and MUST avoid retaining conversation history between requests.

#### Scenario: Gateway timeout during model loading
- **GIVEN** one request times out while a shared model load continues
- **WHEN** initialization later completes
- **THEN** the timed-out request does not start inference or return a late answer and a subsequent request may use the ready model

#### Scenario: Concurrent generation and cancellation
- **GIVEN** two generation requests use one adapter and one is canceled
- **WHEN** the requests settle
- **THEN** the other request receives only its own result, and no response includes context from the canceled request

#### Scenario: Provider is unavailable in local-ai mode
- **GIVEN** browser-local initialization or generation fails or times out
- **WHEN** the gateway handles the provider failure in `local-ai` mode
- **THEN** existing local fallback or escalation behavior applies and no remote provider is invoked

#### Scenario: Provider is unavailable in hybrid mode
- **GIVEN** browser-local initialization or generation fails or times out and a remote provider was explicitly configured
- **WHEN** the gateway handles the provider failure in `hybrid` mode
- **THEN** existing provider ordering and fallback behavior applies, and only the explicitly configured remote provider may receive the query and evidence

#### Scenario: Cancellation and timeout preserve request isolation
- **GIVEN** a generation request is canceled or times out while initialization, queueing, or inference is in progress
- **WHEN** the canceled operation later settles
- **THEN** the caller receives no late answer, shared initialization remains available to other callers, and later requests receive no query, evidence, or answer data from the canceled request

### Requirement: Backward-compatible local-first integration
The WebLLM provider MUST be additive to the existing gateway and provider-generation behavior, preserve existing retrieval results and response fields, and remain opt-in under the existing execution modes.

#### Scenario: Existing retrieval-only behavior
- **GIVEN** an application uses the default `retrieval-only` mode, including when a WebLLM adapter is configured
- **WHEN** the gateway answers a query
- **THEN** it retains existing retrieval-only behavior and does not initialize or invoke WebLLM

#### Scenario: Existing provider-generation behavior
- **GIVEN** an application uses an existing Ollama or Azure OpenAI provider without selecting WebLLM
- **WHEN** the gateway generates an answer
- **THEN** existing provider selection, result metadata, fallback, retrieval, and provenance behavior remain unchanged