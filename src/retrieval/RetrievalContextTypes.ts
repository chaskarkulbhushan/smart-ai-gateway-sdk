export interface ContextEvidence {
  readonly evidence: string;
  readonly documentId: string;
  readonly chunkId: string | undefined;
  readonly retrievalDocumentId: string;
  readonly documentMetadata: Readonly<Record<string, unknown>>;
  readonly sourceRank: number;
  readonly score: number;
  readonly confidence: number;
}

export interface ContextMatch extends ContextEvidence {
  readonly sourceName: string;
  readonly sourceIndex: number;
  readonly sourceMetadata: Readonly<Record<string, unknown>>;
  readonly contextRank: number;
}

export interface ContextSourceFailure {
  readonly sourceName: string;
  readonly sourceIndex: number;
  readonly code: "search_failed";
}

export interface ContextDiagnostics {
  readonly candidateMatchCount?: number;
  readonly retainedMatchCount?: number;
  readonly filteredMatchCount?: number;
  readonly participatingSourceCount: number;
  readonly successfulSourceCount: number;
  readonly failedSourceCount: number;
  readonly contributingSourceCount: number;
  readonly matchCount: number;
  readonly evidenceCharacterCount: number;
  readonly sourceCoverage: number;
  readonly failures: readonly ContextSourceFailure[];
}

export interface RetrievalContext {
  readonly query: string;
  readonly matches: readonly ContextMatch[];
  readonly diagnostics: ContextDiagnostics;
}

export interface ContextSourceAdapter {
  readonly sourceName: string;
  readonly sourceMetadata: Readonly<Record<string, unknown>>;
  initialize(): Promise<void>;
  searchMany(query: string, limit: number): Promise<readonly ContextEvidence[]>;
}

export interface ContextSourceRegistration {
  readonly sourceIndex: number;
  readonly adapter: ContextSourceAdapter;
}