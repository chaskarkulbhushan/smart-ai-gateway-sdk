export type ProviderType = "local" | "remote";

export type GatewayExecutionMode = "retrieval-only" | "local-ai" | "hybrid";

export interface ProviderMetadata {
  readonly [key: string]: unknown;
}

export interface ProviderEvidence {
  readonly reference: string;
  readonly evidence: string;
  readonly sourceName: string;
  readonly documentId: string;
  readonly chunkId?: string;
  readonly sourceRank: number;
  readonly contextRank: number;
  readonly score: number;
  readonly confidence: number;
}

export interface ProviderExecutionConfig {
  readonly mode: Exclude<GatewayExecutionMode, "retrieval-only">;
  readonly timeoutMs: number;
  readonly signal?: AbortSignal;
  readonly temperature?: number;
  readonly maxTokens?: number;
}

export interface ProviderGenerationSettings {
  readonly timeoutMs?: number;
  readonly temperature?: number;
  readonly maxTokens?: number;
}

export interface ProviderGenerationRequest {
  readonly query: string;
  readonly evidence: readonly ProviderEvidence[];
  readonly execution: ProviderExecutionConfig;
}

export interface ProviderGenerationResult {
  readonly answer: string;
  readonly provider: string;
  readonly providerType: ProviderType;
  readonly model?: string;
  readonly evidenceReferences?: readonly string[];
}

export interface ProviderAdapter {
  readonly provider: string;
  readonly providerType: ProviderType;
  readonly model?: string;
  readonly metadata: ProviderMetadata;
  generate(request: ProviderGenerationRequest): Promise<ProviderGenerationResult>;
}