import type { ProviderType } from "../providers/ProviderAdapter.js";

/** Standard response returned by a gateway question-routing decision. */
export interface AskResult {
  answer: string;
  source: "local" | "llm";
  confidence: number;
  matchedSource?: string;
  reason: string;
  processingTimeMs: number;
  generation?: GeneratedAnswerMetadata;
}

export interface GeneratedAnswerMetadata {
  readonly executionMode: "local-ai" | "hybrid";
  readonly attempted: boolean;
  readonly outcome: "not_attempted" | "success" | "failure";
  readonly provider?: string;
  readonly providerType?: ProviderType;
  readonly model?: string;
  readonly evidenceReferences?: readonly string[];
  readonly attempts?: readonly ProviderAttemptMetadata[];
}

export interface ProviderAttemptMetadata {
  readonly provider: string;
  readonly providerType: ProviderType;
  readonly outcome: "success" | "provider_error" | "timeout" | "invalid_response";
}