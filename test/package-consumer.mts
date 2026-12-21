import { MarkdownSource, SmartAIGateway, WebLLMAdapter } from "smart-ai-gateway-sdk";
import type {
  EmbeddingService,
  KnowledgeSource,
  MarkdownDocument,
  MarkdownSourceOptions,
  AnswerStrategy,
  RetrievalContext,
  RetrievalContextOptions,
  WebLLMAdapterOptions,
  WebLLMInitializationProgress,
} from "smart-ai-gateway-sdk";

const webLLMOptions: WebLLMAdapterOptions = { model: "model-id", onProgress: (progress: WebLLMInitializationProgress) => { void progress; } };
const webLLMProvider = new WebLLMAdapter(webLLMOptions);

const documents: readonly MarkdownDocument[] = [
  { id: "guide", content: "# Guide", reference: "guide.md", metadata: { team: "platform" } },
];
const embeddingService: EmbeddingService = {
  async initialize() {},
  async getEmbedding() { return [1, 0]; },
};
const options: MarkdownSourceOptions = { documents, embeddingService };
const source: KnowledgeSource = new MarkdownSource(options);
const retrievalContextOptions: RetrievalContextOptions = { topK: 3, minConfidence: 0.70 };
const answerStrategy: AnswerStrategy = "generate-first";
const gateway = new SmartAIGateway({ sources: [source], retrievalContext: retrievalContextOptions, answerStrategy });
const contextPromise: Promise<RetrievalContext> = gateway.retrieveContext("query", 5);
type ContextMatchFromResult = RetrievalContext["matches"][number];

// @ts-expect-error Retrieval implementations are not part of the public API.
type HiddenRetriever = typeof import("smart-ai-gateway-sdk").DefaultSemanticRetriever;
// @ts-expect-error The Markdown parser adapter is source-local.
type HiddenParser = typeof import("smart-ai-gateway-sdk").parseMarkdown;
// @ts-expect-error Context collection is not a public API.
type HiddenCollector = typeof import("smart-ai-gateway-sdk").collectRetrievalContext;
// @ts-expect-error Context registration is not a public API.
type HiddenRegistry = typeof import("smart-ai-gateway-sdk").registerContextSource;

void source;
void webLLMProvider;
void contextPromise;
void retrievalContextOptions;
void (null as unknown as ContextMatchFromResult);
void (null as unknown as HiddenRetriever);
void (null as unknown as HiddenParser);
void (null as unknown as HiddenCollector);
void (null as unknown as HiddenRegistry);