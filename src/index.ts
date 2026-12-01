export { SmartAIGateway } from "./core/SmartAIGateway.js";
export { FAQSource } from "./sources/FAQSource.js";
export { JsonSource } from "./sources/JsonSource.js";
export { MarkdownSource } from "./sources/MarkdownSource.js";
export { BrowserEmbeddingService } from "./embeddings/BrowserEmbeddingService.js";

export type { SmartAIGatewayOptions } from "./models/SmartAIGatewayOptions.js";
export type { KnowledgeSource } from "./sources/KnowledgeSource.js";
export type { EmbeddingService } from "./embeddings/EmbeddingService.js";
export type { AskResult } from "./models/AskResult.js";
export type { KnowledgeResult } from "./models/KnowledgeResult.js";
export type { FAQEntry } from "./models/FAQEntry.js";
export type { JsonRecord, JsonSourceDiagnostic, JsonSourceOptions, JsonValue } from "./sources/JsonSourceTypes.js";
export type { MarkdownDocument, MarkdownSourceOptions } from "./sources/MarkdownSourceTypes.js";
export type { GatewayMetrics } from "./analytics/GatewayMetrics.js";
export type {
  ContextDiagnostics,
  ContextEvidence,
  ContextMatch,
  ContextSourceFailure,
  RetrievalContext,
} from "./retrieval/RetrievalContextTypes.js";