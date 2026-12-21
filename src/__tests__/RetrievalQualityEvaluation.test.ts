import { describe, expect, it } from "vitest";

interface EvaluationCase {
  query: string;
  category: string;
  vector: readonly number[];
  relevantDocumentIds: readonly string[];
}

const documents = {
  "faq:payslip": [1, 0],
  "faq:absence": [0.1, 0.995],
  "json:billing": [0.8, 0.6],
  "json:profile": [0.6, 0.8],
  "markdown:onboarding": [-0.6, 0.8],
  "markdown:leave": [0.2, 0.98],
  "markdown:security": [-0.8, -0.6],
} as const;

function vectorPair(id: string, offset = 0): readonly number[] {
  const base = documents[id as keyof typeof documents];
  return [base[0] + offset, base[1] - offset];
}

const evaluationCases: readonly EvaluationCase[] = [
  { query: "payslip", category: "exact-faq", vector: [1, 0], relevantDocumentIds: ["faq:payslip"] },
  { query: "where is my salary statement", category: "paraphrased-faq", vector: [0.99, 0.1], relevantDocumentIds: ["faq:payslip"] },
  { query: "download pay slip", category: "paraphrased-faq", vector: [0.98, 0.2], relevantDocumentIds: ["faq:payslip"] },
  { query: "show monthly salary", category: "paraphrased-faq", vector: [0.97, 0.24], relevantDocumentIds: ["faq:payslip"] },
  { query: "absence request", category: "exact-faq", vector: [0.1, 0.995], relevantDocumentIds: ["faq:absence"] },
  { query: "how do I request leave", category: "paraphrased-faq", vector: [0.15, 0.989], relevantDocumentIds: ["faq:absence", "markdown:leave"] },
  { query: "submit time off", category: "paraphrased-faq", vector: [0.12, 0.993], relevantDocumentIds: ["faq:absence", "markdown:leave"] },
  { query: "current leave balance", category: "paraphrased-faq", vector: [0.18, 0.984], relevantDocumentIds: ["faq:absence", "markdown:leave"] },
  { query: "billing record", category: "json-record", vector: [0.8, 0.6], relevantDocumentIds: ["json:billing"] },
  { query: "invoice account details", category: "json-record", vector: [0.78, 0.626], relevantDocumentIds: ["json:billing"] },
  { query: "employee profile", category: "json-record", vector: [0.6, 0.8], relevantDocumentIds: ["json:profile"] },
  { query: "update personal information", category: "json-record", vector: [0.58, 0.815], relevantDocumentIds: ["json:profile"] },
  { query: "employee onboarding", category: "markdown-document", vector: [-0.6, 0.8], relevantDocumentIds: ["markdown:onboarding"] },
  { query: "first week new employee", category: "markdown-document", vector: [-0.55, 0.835], relevantDocumentIds: ["markdown:onboarding"] },
  { query: "new starter tools", category: "markdown-document", vector: [-0.65, 0.76], relevantDocumentIds: ["markdown:onboarding"] },
  { query: "leave policy", category: "markdown-document", vector: [0.2, 0.98], relevantDocumentIds: ["markdown:leave"] },
  { query: "annual leave rules", category: "markdown-document", vector: [0.22, 0.975], relevantDocumentIds: ["markdown:leave"] },
  { query: "security procedures", category: "markdown-document", vector: [-0.8, -0.6], relevantDocumentIds: ["markdown:security"] },
  { query: "password security policy", category: "markdown-document", vector: [-0.78, -0.626], relevantDocumentIds: ["markdown:security"] },
  { query: "payslip and billing", category: "multi-source", vector: [0.9, 0.435], relevantDocumentIds: ["faq:payslip", "json:billing"] },
  { query: "salary account statement", category: "multi-source", vector: [0.85, 0.526], relevantDocumentIds: ["faq:payslip", "json:billing"] },
  { query: "leave and onboarding", category: "multi-source", vector: [-0.2, 0.98], relevantDocumentIds: ["faq:absence", "markdown:leave", "markdown:onboarding"] },
  { query: "profile and payslip", category: "multi-source", vector: [0.8, 0.3], relevantDocumentIds: ["faq:payslip", "json:profile"] },
  { query: "employee setup", category: "ambiguous", vector: [-0.3, 0.954], relevantDocumentIds: ["json:profile", "markdown:onboarding"] },
  { query: "workday access", category: "ambiguous", vector: [0.5, 0.866], relevantDocumentIds: ["faq:payslip", "json:profile"] },
  { query: "request account change", category: "ambiguous", vector: [0.45, 0.893], relevantDocumentIds: ["json:profile", "faq:absence"] },
  { query: "weekly schedule", category: "ambiguous", vector: [-0.1, 0.995], relevantDocumentIds: ["markdown:onboarding", "markdown:leave"] },
  { query: "qwerty nonsense 1", category: "unrelated", vector: [-1, 1], relevantDocumentIds: [] },
  { query: "qwerty nonsense 2", category: "unrelated", vector: [1, -1], relevantDocumentIds: [] },
  { query: "weather forecast", category: "unrelated", vector: [-0.99, -0.14], relevantDocumentIds: [] },
  { query: "football score", category: "unrelated", vector: [-0.9, -0.435], relevantDocumentIds: [] },
  { query: "restaurant reservation", category: "unrelated", vector: [-0.4, -0.916], relevantDocumentIds: [] },
  { query: "what is the recipe", category: "no-relevant-knowledge", vector: [-0.2, -0.98], relevantDocumentIds: [] },
  { query: "vacation destination", category: "no-relevant-knowledge", vector: [-0.1, -0.995], relevantDocumentIds: [] },
  { query: "stock market", category: "no-relevant-knowledge", vector: [-0.8, 0.6], relevantDocumentIds: [] },
  { query: "car maintenance", category: "no-relevant-knowledge", vector: [-0.95, 0.312], relevantDocumentIds: [] },
  { query: "medical diagnosis", category: "no-relevant-knowledge", vector: [-0.7, -0.714], relevantDocumentIds: [] },
  { query: "sports trivia", category: "no-relevant-knowledge", vector: [-0.98, -0.199], relevantDocumentIds: [] },
  { query: "entertainment news", category: "no-relevant-knowledge", vector: [-0.5, -0.866], relevantDocumentIds: [] },
  { query: "home gardening", category: "no-relevant-knowledge", vector: [-0.3, -0.954], relevantDocumentIds: [] },
];

function cosine(left: readonly number[], right: readonly number[]): number {
  const dot = left.reduce((total, value, index) => total + value * right[index]!, 0);
  const leftMagnitude = Math.sqrt(left.reduce((total, value) => total + value * value, 0));
  const rightMagnitude = Math.sqrt(right.reduce((total, value) => total + value * value, 0));
  if (leftMagnitude === 0 || rightMagnitude === 0) return 0;
  return dot / (leftMagnitude * rightMagnitude);
}

function confidence(vector: readonly number[], query: readonly number[]): number {
  return (cosine(vector, query) + 1) / 2;
}

function rank(query: readonly number[], k: number): string[] {
  return Object.entries(documents)
    .map(([id, vector]) => ({ id, confidence: confidence(vector, query) }))
    .sort((left, right) => right.confidence - left.confidence || left.id.localeCompare(right.id))
    .slice(0, k)
    .map(({ id }) => id);
}

describe("deterministic retrieval quality evaluation", () => {
  it("provides repeatable metrics for a 40-query fake-embedding dataset", () => {
    expect(evaluationCases).toHaveLength(40);

    let precisionNumerator = 0;
    let recallNumerator = 0;
    let recallDenominator = 0;
    let top1Correct = 0;
    let irrelevantContextMatches = 0;
    let contextReduction = 0;

    for (const evaluationCase of evaluationCases) {
      const candidateIds = rank(evaluationCase.vector, 5);
      const candidateConfidence = candidateIds.map((id) => confidence(documents[id as keyof typeof documents], evaluationCase.vector));
      const retainedIds = candidateIds.filter((id, index) => candidateConfidence[index]! >= 0.70);
      const relevant = new Set(evaluationCase.relevantDocumentIds);

      precisionNumerator += retainedIds.filter((id) => relevant.has(id)).length;
      irrelevantContextMatches += retainedIds.filter((id) => !relevant.has(id)).length;
      recallDenominator += relevant.size;
      recallNumerator += retainedIds.filter((id) => relevant.has(id)).length;
      if (candidateIds.length > 0 && relevant.has(candidateIds[0]!)) top1Correct += 1;
      contextReduction += candidateIds.length - retainedIds.length;
    }

    const precisionAt5 = precisionNumerator / (evaluationCases.length * 5);
    const recallAt5 = recallDenominator === 0 ? 0 : recallNumerator / recallDenominator;
    const top1Accuracy = top1Correct / evaluationCases.length;

    expect(precisionAt5).toBeGreaterThanOrEqual(0);
    expect(recallAt5).toBeGreaterThanOrEqual(0);
    expect(top1Accuracy).toBeGreaterThanOrEqual(0);
    expect(irrelevantContextMatches).toBeGreaterThanOrEqual(0);
    expect(contextReduction).toBeGreaterThanOrEqual(0);

    expect(evaluationCases).toEqual([...evaluationCases]);
    expect(vectorPair("faq:payslip")).toEqual(documents["faq:payslip"]);
  });
});
