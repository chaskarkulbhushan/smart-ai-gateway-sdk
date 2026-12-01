import { BrowserEmbeddingService } from "../embeddings/BrowserEmbeddingService.js";
import type { KnowledgeResult } from "../models/KnowledgeResult.js";
import type { SourceDocument } from "../retrieval/RetrievalContracts.js";
import { createContextSourceAdapter } from "../retrieval/ContextSourceAdapter.js";
import { registerContextSource } from "../retrieval/ContextSourceRegistry.js";
import { DefaultSemanticRetriever, type SemanticRetriever } from "../retrieval/SemanticRetriever.js";
import { parseJsonPath, parseSearchablePaths, resolveJsonPath, resolveSearchablePath } from "./JsonSourcePath.js";
import type { JsonRecord, JsonSourceDiagnostic, JsonSourceOptions, JsonValue } from "./JsonSourceTypes.js";
import type { KnowledgeSource } from "./KnowledgeSource.js";

interface JsonPayload {
  readonly answer: string;
  readonly record?: JsonRecord;
}

interface JsonMetadata {
  readonly recordIndex: number;
}

export class JsonSource implements KnowledgeSource {
  private readonly documents: readonly SourceDocument<JsonPayload, JsonMetadata>[];
  private readonly retriever: SemanticRetriever<JsonPayload, JsonMetadata>;
  private readonly diagnostics: readonly JsonSourceDiagnostic[];

  constructor(options: JsonSourceOptions) {
    if (!options || !Array.isArray(options.records)) {
      throw new TypeError("JsonSource requires a records array.");
    }
    const searchablePaths = parseSearchablePaths(options.searchableFields);
    const answerPath = parseJsonPath(options.answerField);
    if (options.invalidRecordPolicy !== undefined
        && options.invalidRecordPolicy !== "error"
        && options.invalidRecordPolicy !== "skip") {
      throw new TypeError("invalidRecordPolicy must be error or skip.");
    }
    if (options.retainRecord !== undefined && typeof options.retainRecord !== "boolean") {
      throw new TypeError("retainRecord must be a boolean.");
    }

    const documents: SourceDocument<JsonPayload, JsonMetadata>[] = [];
    const diagnostics: JsonSourceDiagnostic[] = [];
    const reject = (diagnostic: JsonSourceDiagnostic): void => {
      if (options.invalidRecordPolicy !== "skip") {
        throw new TypeError(`Invalid JSON record at index ${diagnostic.recordIndex}: ${diagnostic.code}`);
      }
      diagnostics.push(Object.freeze(diagnostic));
    };
    options.records.forEach((record, recordIndex) => {
      if (!isJsonObject(record) || !isJsonValue(record, new Set())) {
        reject({ recordIndex, code: "invalid_json" });
        return;
      }
      const answer = resolveJsonPath(record, answerPath);
      if (answer.kind !== "value" || typeof answer.value !== "string"
          || answer.value.trim().length === 0) {
        reject({ recordIndex, code: "invalid_answer", path: answerPath.label });
        return;
      }
      const lines: string[] = [];
      for (const path of searchablePaths) {
        const value = resolveSearchablePath(record, path);
        if (value.kind === "invalid") {
          reject({ recordIndex, code: "invalid_searchable_field", path: path.label });
          return;
        }
        if (value.kind === "value") {
          lines.push(`${path.label}: ${String(value.value)}`);
        }
      }
      if (lines.length === 0) {
        reject({ recordIndex, code: "invalid_searchable_field", path: searchablePaths[0]!.label });
        return;
      }
      const payload: JsonPayload = options.retainRecord
        ? { answer: answer.value, record: snapshotJson(record) as JsonRecord }
        : { answer: answer.value };
      documents.push({
        id: `json:${recordIndex}`,
        text: lines.join("\n"),
        payload,
        metadata: { recordIndex },
      });
    });
    this.documents = documents;
    this.diagnostics = Object.freeze(diagnostics);
    this.retriever = new DefaultSemanticRetriever(options.embeddingService ?? new BrowserEmbeddingService());
    registerContextSource(this, createContextSourceAdapter({
      sourceName: "JsonSource",
      retriever: this.retriever,
      initialize: () => this.initialize(),
      mapResult: (result) => ({
        evidence: result.document.payload.answer,
        documentId: result.document.id,
        documentMetadata: { ...result.document.metadata },
      }),
    }));
  }

  initialize(): Promise<void> {
    return this.retriever.initialize(this.documents);
  }

  async search(query: string): Promise<KnowledgeResult | null> {
    if (this.documents.length === 0) {
      return null;
    }
    await this.initialize();
    const result = await this.retriever.search(query);
    return result ? { answer: result.document.payload.answer, confidence: result.confidence } : null;
  }

  getName(): string {
    return "JsonSource";
  }

  getDiagnostics(): readonly JsonSourceDiagnostic[] {
    return this.diagnostics;
  }
}

function isJsonObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function isJsonValue(value: unknown, ancestors: Set<object>): value is JsonValue {
  if (value === null || typeof value === "string" || typeof value === "boolean") {
    return true;
  }
  if (typeof value === "number") {
    return Number.isFinite(value);
  }
  if (typeof value !== "object" || (!Array.isArray(value) && !isJsonObject(value))) {
    return false;
  }
  if (ancestors.has(value)) {
    return false;
  }
  ancestors.add(value);
  const values: unknown[] = Array.isArray(value) ? Array.from(value) : Object.values(value);
  const valid = values.every((entry) => isJsonValue(entry, ancestors));
  ancestors.delete(value);
  return valid;
}

function snapshotJson(value: JsonValue): JsonValue {
  if (Array.isArray(value)) {
    return Object.freeze(value.map(snapshotJson)) as unknown as JsonValue[];
  }
  if (value !== null && typeof value === "object") {
    const snapshot = Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, snapshotJson(entry)]),
    ) as JsonRecord;
    return Object.freeze(snapshot);
  }
  return value;
}