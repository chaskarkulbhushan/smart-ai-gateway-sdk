import sdk = require("smart-ai-gateway-sdk");

const documents: readonly sdk.MarkdownDocument[] = [
  { id: "guide", content: "# Guide", reference: "guide.md" },
];
const options: sdk.MarkdownSourceOptions = { documents };
const source: sdk.KnowledgeSource = new sdk.MarkdownSource(options);
const webLLMOptions: sdk.WebLLMAdapterOptions = { model: "model-id" };
const webLLMProvider: sdk.ProviderAdapter = new sdk.WebLLMAdapter(webLLMOptions);
const retrievalContextOptions: sdk.RetrievalContextOptions = { topK: 3, minConfidence: 0.70 };
const answerStrategy: sdk.AnswerStrategy = "generate-first";
const gateway = new sdk.SmartAIGateway({ sources: [source], retrievalContext: retrievalContextOptions, answerStrategy });
const contextPromise: Promise<sdk.RetrievalContext> = gateway.retrieveContext("query", 5);

// @ts-expect-error Retrieval implementations are not part of the public API.
type HiddenRetriever = typeof sdk.DefaultSemanticRetriever;
// @ts-expect-error The Markdown parser adapter is source-local.
type HiddenParser = typeof sdk.parseMarkdown;
// @ts-expect-error Context collection is not a public API.
type HiddenCollector = typeof sdk.collectRetrievalContext;
// @ts-expect-error Context registration is not a public API.
type HiddenRegistry = typeof sdk.registerContextSource;

void source;
void webLLMProvider;
void contextPromise;
void retrievalContextOptions;
void (null as unknown as HiddenRetriever);
void (null as unknown as HiddenParser);
void (null as unknown as HiddenCollector);
void (null as unknown as HiddenRegistry);