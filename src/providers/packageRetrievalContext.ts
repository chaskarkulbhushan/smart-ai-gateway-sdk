import type { RetrievalContext } from "../retrieval/RetrievalContextTypes.js";
import type {
  ProviderEvidence,
  ProviderExecutionConfig,
  ProviderGenerationRequest,
} from "./ProviderAdapter.js";

export function packageRetrievalContext(
  context: RetrievalContext,
  execution: ProviderExecutionConfig,
): ProviderGenerationRequest {
  const evidence: ProviderEvidence[] = [...context.matches]
    .sort((left, right) => left.contextRank - right.contextRank)
    .map((match) => Object.freeze({
      reference: `${encodeURIComponent(match.sourceName)}:${encodeURIComponent(match.retrievalDocumentId)}`,
      evidence: match.evidence,
      sourceName: match.sourceName,
      documentId: match.documentId,
      ...(match.chunkId === undefined ? {} : { chunkId: match.chunkId }),
      sourceRank: match.sourceRank,
      contextRank: match.contextRank,
      score: match.score,
      confidence: match.confidence,
    }));

  return Object.freeze({
    query: context.query,
    evidence: Object.freeze(evidence),
    execution: Object.freeze({ ...execution }),
  });
}