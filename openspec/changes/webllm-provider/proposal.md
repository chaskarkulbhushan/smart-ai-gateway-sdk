# Proposal

## Why

The gateway can generate locally through Ollama, but that requires a separately running service. Browser applications need an opt-in provider that runs a language model on the user's device without an inference backend.

## What Changes

- Add `WebLLMAdapter`, a browser-first local implementation of the existing provider contract, eligible for `local-ai` and `hybrid` modes.
- Require an explicit WebLLM model ID, detect usable WebGPU, expose explicit and lazy initialization with progress, and generate only from the gateway's packaged retrieval evidence.
- Keep queries and evidence on-device; model assets may require network downloads and browser storage.
- Preserve retrieval-only, local-ai, and hybrid routing, existing provider-generation fallback and provenance, and package consumers. Do not require Ollama, Docker, or a backend, and never silently switch models or providers.
- Select WebLLM over a Transformers.js generation pipeline for its browser LLM chat and model-loading APIs; document the tradeoffs in the design.

## Capabilities

### New Capabilities

- `provider-generation`: Add browser-local WebLLM generation to the provider-generation capability currently specified by the unarchived `provider-adapters` change.

### Modified Capabilities

None in the current durable spec inventory.

## Impact

- Add a public provider adapter, its options and lifecycle API, and a WebLLM runtime dependency; keep existing embedding dependencies unchanged.
- Extend provider tests, gateway integration tests, browser/package compatibility checks, and consumer documentation.
- `provider-adapters` defines the existing provider-generation baseline but has not yet been synced to the main specs. Sync or archive it first, then merge this additive delta into the same `provider-generation` capability; do not overwrite its existing requirements.
- No changes to retrieval ranking, source contracts, default retrieval-only behavior, streaming, or model training are in scope.