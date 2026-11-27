import { describe, expect, expectTypeOf, it } from "vitest";
import type {
  JsonRecord,
  JsonSourceDiagnostic,
  JsonSourceOptions,
  JsonValue,
} from "../sources/JsonSourceTypes.js";

describe("JSON source types", () => {
  it("accepts structured records and readonly configuration arrays", () => {
    const records: readonly JsonRecord[] = [{
      product: { name: "Billing", tags: ["service", null, true, 3] },
      answer: "Available",
    }];
    const options: JsonSourceOptions = {
      records,
      searchableFields: ["product.name"] as const,
      answerField: "answer",
      invalidRecordPolicy: "skip",
      retainRecord: true,
    };
    const diagnostic: JsonSourceDiagnostic = {
      recordIndex: 0,
      code: "invalid_answer",
      path: "answer",
    };

    expectTypeOf(options.records).toEqualTypeOf<readonly JsonRecord[]>();
    expectTypeOf(options.searchableFields).toEqualTypeOf<readonly string[]>();
    expectTypeOf(records[0]!.product).toEqualTypeOf<JsonValue | undefined>();
    expect(diagnostic.code).toBe("invalid_answer");
  });
});