import type { KnowledgeSource } from "../sources/KnowledgeSource.js";
import type {
  ContextSourceAdapter,
  ContextSourceRegistration,
} from "./RetrievalContextTypes.js";

const contextSourceAdapters = new WeakMap<KnowledgeSource, ContextSourceAdapter>();

export function registerContextSource(
  source: KnowledgeSource,
  adapter: ContextSourceAdapter,
): void {
  contextSourceAdapters.set(source, adapter);
}

export function resolveContextSources(
  sources: readonly KnowledgeSource[],
): readonly ContextSourceRegistration[] {
  const registrations: ContextSourceRegistration[] = [];
  for (const source of sources) {
    const adapter = contextSourceAdapters.get(source);
    if (adapter) {
      registrations.push({ sourceIndex: registrations.length, adapter });
    }
  }
  return Object.freeze(registrations.map((registration) => Object.freeze(registration)));
}