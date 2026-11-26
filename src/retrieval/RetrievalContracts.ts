export interface SourceDocument<TPayload = unknown, TMetadata = unknown> {
  readonly id: string;
  readonly text: string;
  readonly payload: TPayload;
  readonly metadata: TMetadata;
}

export interface IndexedDocument<TPayload = unknown, TMetadata = unknown>
  extends SourceDocument<TPayload, TMetadata> {
  readonly embedding: readonly number[];
}

export interface RetrievalResult<TPayload = unknown, TMetadata = unknown> {
  readonly document: IndexedDocument<TPayload, TMetadata>;
  readonly score: number;
  readonly confidence: number;
  readonly rank: number;
}

export interface SimilarityStrategy {
  compare(left: readonly number[], right: readonly number[]): number;
}

export type ConfidenceTransform = (score: number) => number;
