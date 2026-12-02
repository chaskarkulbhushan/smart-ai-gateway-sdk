import type {
  ProviderAdapter,
  ProviderGenerationRequest,
  ProviderGenerationResult,
} from "./ProviderAdapter.js";

export interface OllamaAdapterOptions {
  readonly endpoint: string;
  readonly model: string;
  readonly fetch?: typeof fetch;
}

interface OllamaChatResponse {
  readonly model?: unknown;
  readonly message?: {
    readonly content?: unknown;
  };
}

export class OllamaAdapter implements ProviderAdapter {
  readonly provider = "ollama";
  readonly providerType = "local" as const;
  readonly model: string;
  readonly metadata: Readonly<Record<string, unknown>>;

  private readonly endpoint: string;
  private readonly fetcher: typeof fetch;

  constructor(options: OllamaAdapterOptions) {
    if (!options || typeof options.model !== "string" || options.model.trim().length === 0) {
      throw new TypeError("Ollama model must be a non-empty string.");
    }
    if (typeof options.endpoint !== "string" || options.endpoint.trim().length === 0) {
      throw new TypeError("Ollama endpoint must be a non-empty URL.");
    }

    const endpoint = new URL(options.endpoint);
    if (
      (endpoint.protocol !== "http:" && endpoint.protocol !== "https:") ||
      endpoint.username.length > 0 ||
      endpoint.password.length > 0 ||
      endpoint.search.length > 0 ||
      endpoint.hash.length > 0
    ) {
      throw new TypeError("Ollama endpoint must be an HTTP(S) URL without credentials or query values.");
    }

    this.endpoint = endpoint.toString().replace(/\/$/, "");
    this.model = options.model;
    this.metadata = Object.freeze({ endpoint: this.endpoint });
    this.fetcher = options.fetch ?? globalThis.fetch.bind(globalThis);
  }

  async generate(request: ProviderGenerationRequest): Promise<ProviderGenerationResult> {
    const options: Record<string, number> = {};
    if (request.execution.temperature !== undefined) {
      options.temperature = request.execution.temperature;
    }
    if (request.execution.maxTokens !== undefined) {
      options.num_predict = request.execution.maxTokens;
    }

    const response = await this.fetcher(`${this.endpoint}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model: this.model,
        stream: false,
        messages: [
          {
            role: "system",
            content: "Answer using only the supplied evidence. If it is insufficient, say so. Do not invent citations.",
          },
          {
            role: "user",
            content: formatUserPrompt(request),
          },
        ],
        ...(Object.keys(options).length === 0 ? {} : { options }),
      }),
      ...(request.execution.signal === undefined ? {} : { signal: request.execution.signal }),
    });

    if (!response.ok) {
      throw new Error("Ollama request failed.");
    }

    const payload = await response.json() as OllamaChatResponse;
    if (typeof payload.message?.content !== "string") {
      throw new Error("Ollama returned an invalid response.");
    }

    return {
      answer: payload.message.content,
      provider: this.provider,
      providerType: this.providerType,
      model: typeof payload.model === "string" ? payload.model : this.model,
    };
  }
}

function formatUserPrompt(request: ProviderGenerationRequest): string {
  const evidence = request.evidence
    .map(({ reference, evidence: text }) => `[${reference}] ${text}`)
    .join("\n\n");
  return `Question:\n${request.query}\n\nEvidence:\n${evidence}`;
}