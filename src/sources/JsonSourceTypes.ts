import type { EmbeddingService } from "../embeddings/EmbeddingService.js";

export type JsonValue = null | boolean | number | string | JsonValue[] | JsonRecord;

export interface JsonRecord {
  [key: string]: JsonValue;
}

export interface JsonSourceOptions {
  records: readonly JsonRecord[];
  searchableFields: readonly string[];
  answerField: string;
  embeddingService?: EmbeddingService;
  invalidRecordPolicy?: "error" | "skip";
  retainRecord?: boolean;
}

export interface JsonSourceDiagnostic {
  readonly recordIndex: number;
  readonly code: "invalid_json" | "invalid_answer" | "invalid_searchable_field";
  readonly path?: string;
}