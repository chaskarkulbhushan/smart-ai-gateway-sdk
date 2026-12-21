import type { KnowledgeSource } from "../sources/KnowledgeSource.js";
import { resolveContextSources } from "./ContextSourceRegistry.js";
import type {
  ContextDiagnostics,
  ContextMatch,
  ContextSourceFailure,
  RetrievalContext,
} from "./RetrievalContextTypes.js";

export async function collectRetrievalContext(
  sources: readonly KnowledgeSource[],
  query: string,
  limit: number,
  minConfidence?: number,
): Promise<RetrievalContext> {
  validateLimit(limit);
  validateOptionalMinConfidence(minConfidence);
  if (limit === 0) {
    return createContext(query, [], emptyDiagnostics());
  }

  const registrations = resolveContextSources(sources);
  if (registrations.length === 0) {
    return createContext(query, [], emptyDiagnostics());
  }

  await Promise.all(registrations.map(({ adapter }) => adapter.initialize()));
  const searchOutcomes = await Promise.allSettled(
    registrations.map(({ adapter }) => adapter.searchMany(query, limit)),
  );
  const candidates: ContextMatch[] = [];
  const failures: ContextSourceFailure[] = [];
  let successfulSourceCount = 0;
  searchOutcomes.forEach((outcome, index) => {
    const registration = registrations[index]!;
    if (outcome.status === "rejected") {
      failures.push({
        sourceName: registration.adapter.sourceName,
        sourceIndex: registration.sourceIndex,
        code: "search_failed",
      });
      return;
    }
    successfulSourceCount += 1;
    outcome.value.forEach((result) => candidates.push({
      ...result,
      sourceName: registration.adapter.sourceName,
      sourceIndex: registration.sourceIndex,
      sourceMetadata: registration.adapter.sourceMetadata,
      contextRank: 0,
    }));
  });

  candidates.sort((left, right) => {
    if (left.confidence !== right.confidence) {
      return right.confidence - left.confidence;
    }
    if (left.sourceIndex !== right.sourceIndex) {
      return left.sourceIndex - right.sourceIndex;
    }
    return left.sourceRank - right.sourceRank;
  });
  const rankedCandidates = candidates.slice(0, limit);
  const matches = rankedCandidates
    .filter((match) => minConfidence === undefined || match.confidence >= minConfidence)
    .map((match, index) => Object.freeze({ ...match, contextRank: index + 1 }));
  const contributingSourceCount = new Set(matches.map((match) => match.sourceIndex)).size;
  const diagnostics: ContextDiagnostics = {
    candidateMatchCount: rankedCandidates.length,
    retainedMatchCount: matches.length,
    filteredMatchCount: rankedCandidates.length - matches.length,
    participatingSourceCount: registrations.length,
    successfulSourceCount,
    failedSourceCount: failures.length,
    contributingSourceCount,
    matchCount: matches.length,
    evidenceCharacterCount: matches.reduce(
      (total, match) => total + Array.from(match.evidence).length,
      0,
    ),
    sourceCoverage: contributingSourceCount / registrations.length,
    failures,
  };
  return createContext(query, matches, diagnostics);
}

function validateLimit(limit: number): void {
  if (!Number.isFinite(limit) || !Number.isInteger(limit) || limit < 0) {
    throw new RangeError("limit must be a finite non-negative integer.");
  }
}

function validateOptionalMinConfidence(minConfidence: number | undefined): void {
  if (
    minConfidence !== undefined &&
    (
      typeof minConfidence !== "number" ||
      !Number.isFinite(minConfidence) ||
      minConfidence < 0 ||
      minConfidence > 1
    )
  ) {
    throw new RangeError("retrievalContext.minConfidence must be a finite number between 0 and 1.");
  }
}

function emptyDiagnostics(): ContextDiagnostics {
  return {
    candidateMatchCount: 0,
    retainedMatchCount: 0,
    filteredMatchCount: 0,
    participatingSourceCount: 0,
    successfulSourceCount: 0,
    failedSourceCount: 0,
    contributingSourceCount: 0,
    matchCount: 0,
    evidenceCharacterCount: 0,
    sourceCoverage: 0,
    failures: [],
  };
}

function createContext(
  query: string,
  matches: readonly ContextMatch[],
  diagnostics: ContextDiagnostics,
): RetrievalContext {
  return Object.freeze({
    query,
    matches: Object.freeze([...matches]),
    diagnostics: Object.freeze({
      ...diagnostics,
      failures: Object.freeze([...diagnostics.failures]),
    }),
  });
}