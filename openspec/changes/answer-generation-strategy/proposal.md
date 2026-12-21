# Proposal

## Why

Smart AI Gateway currently always returns a retrieved answer when the best local result meets `threshold`, even for applications that need provider-backed explanations or synthesis. Applications need an explicit, backward-compatible policy that chooses between direct retrieval and evidence-grounded generation.

## What Changes

- Add an optional public `answerStrategy` configuration with `retrieval-first` and `generate-first` values.
- Default `answerStrategy` to `retrieval-first`, preserving existing gateway behavior.
- Add a generate-first orchestration path that uses qualifying `RetrievalContext` evidence and existing provider fallback.
- Accept `retrieval-only + generate-first` and give the execution mode precedence; no provider is invoked.
- Reuse the existing context top-K and minimum-confidence filtering rather than adding a new retrieval engine or filter.
- Preserve the independent answer acceptance `threshold` and context relevance `retrievalContext.minConfidence` semantics.
- Define separate no-evidence fallbacks: return a direct local answer only when it meets `threshold`; otherwise return standardized llm escalation with generation `not_attempted`.
- Distinguish source initialization failure, per-source search failure, and provider initialization/generation failure.
- Recommend deterministic escalation after generation fails: return the existing standardized escalation result rather than a silent retrieved chunk fallback.
- Document the accepted generate-first performance tradeoff of one Router search plus one RetrievalContext retrieval pass, with no caching or retrieval reuse in this sprint.
- Preserve provider identity, model metadata, evidence provenance, timeout behavior, privacy boundaries, metrics semantics, and concurrent request isolation.

## Capabilities

### New Capabilities

- `answer-generation-strategy`: Define retrieval-first and generate-first answer orchestration across existing execution modes and provider-generation behavior.

### Modified Capabilities

- `smart-ai-gateway`: Add optional answer-strategy configuration and strategy-aware answer orchestration while preserving existing `ask()`, retrieval-only, threshold, context, metrics, and AskResult behavior.

## Impact

- Public API: additive `answerStrategy?: AnswerStrategy` and exported `AnswerStrategy` type on `SmartAIGatewayOptions`.
- Core: `SmartAIGateway.ask()` orchestration gains a generate-first branch using existing Router and RetrievalContext components.
- Context: existing top-K, relevance filtering, consecutive context ranks, and diagnostics remain the source of provider evidence.
- Providers: provider request, response, timeout, fallback, locality, and credential contracts remain unchanged.
- Metrics: one gateway request remains one local or escalation count; generation failure remains an escalation, and not-attempted generation is not a provider failure.
- Tests: all six execution-mode and strategy combinations, separate high/low no-evidence cases, source initialization/search failures, provider initialization/generation failures, fallback, metadata, privacy, metrics, concurrency, package exports, and regression coverage.
- Dependencies: no new runtime dependency or infrastructure.

## Non-goals

- PromptBuilder implementation or provider prompt strategy changes.
- New provider adapters, knowledge sources, embedding models, retrieval algorithms, reranking, vector databases, or ANN indexing.
- Tool calling, MCP, agent workflows, chat memory, streaming, persistent caches, workers, citation UI, dashboards, or UI redesign.
