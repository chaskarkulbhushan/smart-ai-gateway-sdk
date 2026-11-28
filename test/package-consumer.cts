import sdk = require("smart-ai-gateway-sdk");

const documents: readonly sdk.MarkdownDocument[] = [
  { id: "guide", content: "# Guide", reference: "guide.md" },
];
const options: sdk.MarkdownSourceOptions = { documents };
const source: sdk.KnowledgeSource = new sdk.MarkdownSource(options);

// @ts-expect-error Retrieval implementations are not part of the public API.
type HiddenRetriever = typeof sdk.DefaultSemanticRetriever;
// @ts-expect-error The Markdown parser adapter is source-local.
type HiddenParser = typeof sdk.parseMarkdown;

void source;
void (null as unknown as HiddenRetriever);
void (null as unknown as HiddenParser);