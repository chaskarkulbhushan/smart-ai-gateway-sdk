export interface JsonFieldPath {
  readonly label: string;
  readonly segments: readonly string[];
}

export type JsonPathResult =
  | { readonly kind: "missing" }
  | { readonly kind: "invalid" }
  | { readonly kind: "value"; readonly value: unknown };

export function parseJsonPath(path: unknown): JsonFieldPath {
  if (typeof path !== "string" || path.length === 0) {
    throw new TypeError("Field paths must be non-empty strings.");
  }

  const segments: string[] = [];
  let segment = "";
  for (let index = 0; index < path.length; index += 1) {
    const character = path[index]!;
    if (character === "\\") {
      const escaped = path[index + 1];
      if (escaped !== "." && escaped !== "\\") {
        throw new TypeError("Field paths contain an invalid escape.");
      }
      segment += escaped;
      index += 1;
    } else if (character === ".") {
      if (segment.length === 0) {
        throw new TypeError("Field paths cannot contain empty segments.");
      }
      segments.push(segment);
      segment = "";
    } else {
      segment += character;
    }
  }
  if (segment.length === 0) {
    throw new TypeError("Field paths cannot contain empty segments.");
  }
  segments.push(segment);
  return { label: path, segments };
}

export function parseSearchablePaths(paths: unknown): readonly JsonFieldPath[] {
  if (!Array.isArray(paths) || paths.length === 0) {
    throw new TypeError("searchableFields must be a non-empty array.");
  }

  const seen = new Set<string>();
  return paths.map((path: unknown) => {
    const parsed = parseJsonPath(path);
    const identity = JSON.stringify(parsed.segments);
    if (seen.has(identity)) {
      throw new TypeError("searchableFields must not contain duplicate paths.");
    }
    seen.add(identity);
    return parsed;
  });
}

export function resolveJsonPath(record: unknown, path: JsonFieldPath): JsonPathResult {
  let value: unknown = record;
  for (const segment of path.segments) {
    if (Array.isArray(value)) {
      return { kind: "invalid" };
    }
    if (value === null || typeof value !== "object"
        || !Object.prototype.hasOwnProperty.call(value, segment)) {
      return { kind: "missing" };
    }
    value = (value as Record<string, unknown>)[segment];
  }
  return { kind: "value", value };
}

export function resolveSearchablePath(record: unknown, path: JsonFieldPath): JsonPathResult {
  const result = resolveJsonPath(record, path);
  if (result.kind !== "value") {
    return result;
  }
  const { value } = result;
  if (value === null || value === undefined
      || (typeof value === "string" && value.trim().length === 0)) {
    return { kind: "missing" };
  }
  if (typeof value === "string" || typeof value === "boolean"
      || (typeof value === "number" && Number.isFinite(value))) {
    return result;
  }
  return { kind: "invalid" };
}