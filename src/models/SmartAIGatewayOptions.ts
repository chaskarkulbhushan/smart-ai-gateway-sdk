import type { KnowledgeSource } from "../sources/KnowledgeSource.js";
import type {
  GatewayExecutionMode,
  ProviderAdapter,
  ProviderGenerationSettings,
} from "../providers/ProviderAdapter.js";

/** Controls whether known answers or provider generation take precedence. */
export type AnswerStrategy = "retrieval-first" | "generate-first";

/** Optional retrieval-evidence selection settings. */
export interface RetrievalContextOptions {
  /** Maximum total context matches; defaults to 5 for provider generation. */
  topK?: number;
  /** Inclusive minimum confidence for retained generation evidence. */
  minConfidence?: number;
}

/** Configuration accepted by SmartAIGateway. */
export interface SmartAIGatewayOptions {
  /** Confidence boundary reserved for gateway routing; defaults to 0.85. */
  threshold?: number;
  /** Knowledge sources initialized by the gateway. At least one is required. */
  sources: KnowledgeSource[];
  /** Estimated cost of one avoided LLM call; defaults to 0. */
  estimatedLlmCostPerCall?: number;
  /** Answer-generation mode; defaults to retrieval-only. */
  executionMode?: GatewayExecutionMode;
  /** Explicitly configured generation providers. */
  providers?: readonly ProviderAdapter[];
  /** Per-request generation settings. */
  generation?: ProviderGenerationSettings;
  /** Optional retrieval-context evidence selection settings. */
  retrievalContext?: RetrievalContextOptions;
  /** Answer precedence; defaults to retrieval-first. */
  answerStrategy?: AnswerStrategy | undefined;
}