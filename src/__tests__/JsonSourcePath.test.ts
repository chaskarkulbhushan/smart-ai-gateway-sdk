import { describe, expect, it } from "vitest";
import {
  parseJsonPath,
  parseSearchablePaths,
  resolveJsonPath,
  resolveSearchablePath,
} from "../sources/JsonSourcePath.js";

describe("JSON source field paths", () => {
  it("resolves nested fields, literal dots, backslashes, and top-level keys", () => {
    const record = {
      product: { name: "nested" },
      "product.name": "literal",
      "owner\\email": "mail",
      title: "title",
    };
    expect(resolveJsonPath(record, parseJsonPath("product.name"))).toEqual({ kind: "value", value: "nested" });
    expect(resolveJsonPath(record, parseJsonPath("product\\.name"))).toEqual({ kind: "value", value: "literal" });
    expect(resolveJsonPath(record, parseJsonPath("owner\\\\email"))).toEqual({ kind: "value", value: "mail" });
    expect(resolveJsonPath(record, parseJsonPath("title"))).toEqual({ kind: "value", value: "title" });
  });

  it("rejects malformed, empty, and duplicate paths", () => {
    for (const path of ["", ".name", "name.", "a..b", "a\\q", "a\\"]) {
      expect(() => parseJsonPath(path)).toThrow(TypeError);
    }
    expect(() => parseSearchablePaths([])).toThrow(TypeError);
    expect(() => parseSearchablePaths(["name", "name"])).toThrow(TypeError);
    expect(() => parseSearchablePaths(["name", 1])).toThrow(TypeError);
  });

  it("does not traverse inherited properties, scalar intermediates, or arrays", () => {
    const record = Object.assign(Object.create({ inherited: { title: "hidden" } }), {
      scalar: 3,
      items: [{ title: "no" }],
      "__proto__": "not assigned by object literal",
    });
    expect(resolveJsonPath(record, parseJsonPath("inherited.title"))).toEqual({ kind: "missing" });
    expect(resolveJsonPath(record, parseJsonPath("scalar.title"))).toEqual({ kind: "missing" });
    expect(resolveJsonPath(record, parseJsonPath("missing.title"))).toEqual({ kind: "missing" });
    expect(resolveJsonPath(record, parseJsonPath("items.0.title"))).toEqual({ kind: "invalid" });
    const sensitive = JSON.parse('{"__proto__":{"title":"own"}}') as unknown;
    expect(resolveJsonPath(sensitive, parseJsonPath("__proto__.title"))).toEqual({ kind: "value", value: "own" });
    expect(resolveJsonPath({}, parseJsonPath("__proto__.title"))).toEqual({ kind: "missing" });
  });

  it("classifies searchable scalar, missing, array, and object leaves", () => {
    const path = parseJsonPath("field");
    for (const value of ["text", false, 0]) {
      expect(resolveSearchablePath({ field: value }, path)).toEqual({ kind: "value", value });
    }
    for (const value of [null, "   "]) {
      expect(resolveSearchablePath({ field: value }, path)).toEqual({ kind: "missing" });
    }
    for (const value of [[], {}, Infinity]) {
      expect(resolveSearchablePath({ field: value }, path)).toEqual({ kind: "invalid" });
    }
  });
});