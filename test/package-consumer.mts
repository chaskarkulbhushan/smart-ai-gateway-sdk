import { MarkdownSource } from "smart-ai-gateway-sdk";
import type {
  EmbeddingService,
  KnowledgeSource,
  MarkdownDocument,
  MarkdownSourceOptions,
} from "smart-ai-gateway-sdk";

const documents: readonly MarkdownDocument[] = [
  { id: "guide", content: "# Guide", reference: "guide.md", metadata: { team: "platform" } },
];
const embeddingService: EmbeddingService = {
  async initialize() {},
  async getEmbedding() { return [1, 0]; },
};
const options: MarkdownSourceOptions = { documents, embeddingService };
const source: KnowledgeSource = new MarkdownSource(options);

// @ts-expect-error Retrieval implementations are not part of the public API.
type HiddenRetriever = typeof import("smart-ai-gateway-sdk").DefaultSemanticRetriever;
// @ts-expect-error The Markdown parser adapter is source-local.
type HiddenParser = typeof import("smart-ai-gateway-sdk").parseMarkdown;
// @ts-expect-error Retrieval context models are internal.
type HiddenContext = import("smart-ai-gateway-sdk").RetrievalContext;
// @ts-expect-error Context match models are internal.
type HiddenMatch = import("smart-ai-gateway-sdk").ContextMatch;
// @ts-expect-error Context diagnostics are internal.
type HiddenDiagnostics = import("smart-ai-gateway-sdk").ContextDiagnostics;
// @ts-expect-error Context collection is not a public API.
type HiddenCollector = typeof import("smart-ai-gateway-sdk").collectRetrievalContext;
// @ts-expect-error Context registration is not a public API.
type HiddenRegistry = typeof import("smart-ai-gateway-sdk").registerContextSource;

void source;
void (null as unknown as HiddenRetriever);
void (null as unknown as HiddenParser);
void (null as unknown as HiddenContext);
void (null as unknown as HiddenMatch);
void (null as unknown as HiddenDiagnostics);
void (null as unknown as HiddenCollector);
void (null as unknown as HiddenRegistry);