import type {
  ProviderAdapter,
  ProviderGenerationRequest,
  ProviderGenerationResult,
} from "./ProviderAdapter.js";

export interface AzureOpenAICredentialSource {
  readonly type: "api-key" | "bearer";
  getCredential(): string | Promise<string>;
}

export interface AzureOpenAIAdapterOptions {
  readonly endpoint: string;
  readonly deployment: string;
  readonly apiVersion: string;
  readonly credential: AzureOpenAICredentialSource;
  readonly fetch?: typeof fetch;
}

interface AzureChatResponse {
  readonly model?: unknown;
  readonly choices?: readonly {
    readonly message?: {
      readonly content?: unknown;
    };
  }[];
}

export class AzureOpenAIAdapter implements ProviderAdapter {
  readonly provider = "azure-openai";
  readonly providerType = "remote" as const;
  readonly metadata: Readonly<Record<string, unknown>>;

  private readonly endpoint: string;
  private readonly deployment: string;
  private readonly apiVersion: string;
  private readonly credential: AzureOpenAICredentialSource;
  private readonly fetcher: typeof fetch;

  constructor(options: AzureOpenAIAdapterOptions) {
    if (!options || typeof options.endpoint !== "string" || options.endpoint.trim().length === 0) {
      throw new TypeError("Azure OpenAI endpoint must be a non-empty HTTPS URL.");
    }
    if (typeof options.deployment !== "string" || options.deployment.trim().length === 0) {
      throw new TypeError("Azure OpenAI deployment must be a non-empty string.");
    }
    if (typeof options.apiVersion !== "string" || options.apiVersion.trim().length === 0) {
      throw new TypeError("Azure OpenAI API version must be a non-empty string.");
    }
    if (
      !options.credential ||
      (options.credential.type !== "api-key" && options.credential.type !== "bearer") ||
      typeof options.credential.getCredential !== "function"
    ) {
      throw new TypeError("Azure OpenAI runtime credential source is required.");
    }

    const endpoint = new URL(options.endpoint);
    if (
      endpoint.protocol !== "https:" ||
      endpoint.username.length > 0 ||
      endpoint.password.length > 0 ||
      endpoint.search.length > 0 ||
      endpoint.hash.length > 0
    ) {
      throw new TypeError("Azure OpenAI endpoint must be an HTTPS URL without credentials or query values.");
    }

    this.endpoint = endpoint.toString().replace(/\/$/, "");
    this.deployment = options.deployment;
    this.apiVersion = options.apiVersion;
    this.credential = options.credential;
    this.metadata = Object.freeze({
      endpoint: this.endpoint,
      deployment: this.deployment,
      apiVersion: this.apiVersion,
    });
    this.fetcher = options.fetch ?? globalThis.fetch.bind(globalThis);
  }

  async generate(request: ProviderGenerationRequest): Promise<ProviderGenerationResult> {
    let credential: string;
    try {
      credential = await this.credential.getCredential();
    } catch {
      throw new Error("Azure OpenAI runtime credential is unavailable.");
    }
    if (typeof credential !== "string" || credential.trim().length === 0) {
      throw new Error("Azure OpenAI runtime credential is unavailable.");
    }

    const headers: Record<string, string> = { "content-type": "application/json" };
    if (this.credential.type === "api-key") {
      headers["api-key"] = credential;
    } else {
      headers.authorization = `Bearer ${credential}`;
    }

    const options: Record<string, number> = {};
    if (request.execution.temperature !== undefined) {
      options.temperature = request.execution.temperature;
    }
    if (request.execution.maxTokens !== undefined) {
      options.max_tokens = request.execution.maxTokens;
    }

    const url = new URL(
      `/openai/deployments/${encodeURIComponent(this.deployment)}/chat/completions`,
      `${this.endpoint}/`,
    );
    url.searchParams.set("api-version", this.apiVersion);
    let response: Response;
    try {
      response = await this.fetcher(url.toString(), {
        method: "POST",
        headers,
        body: JSON.stringify({
          messages: [
            {
              role: "system",
              content: "Answer using only the supplied evidence. If it is insufficient, say so. Do not invent citations.",
            },
            { role: "user", content: formatUserPrompt(request) },
          ],
          ...(Object.keys(options).length === 0 ? {} : options),
        }),
        ...(request.execution.signal === undefined ? {} : { signal: request.execution.signal }),
      });
    } catch {
      throw new Error("Azure OpenAI request failed.");
    }

    if (!response.ok) {
      throw new Error("Azure OpenAI request failed.");
    }

    let payload: AzureChatResponse;
    try {
      payload = await response.json() as AzureChatResponse;
    } catch {
      throw new Error("Azure OpenAI returned an invalid response.");
    }
    const answer = payload.choices?.[0]?.message?.content;
    if (typeof answer !== "string") {
      throw new Error("Azure OpenAI returned an invalid response.");
    }

    return {
      answer,
      provider: this.provider,
      providerType: this.providerType,
      ...(typeof payload.model === "string" ? { model: payload.model } : {}),
    };
  }
}

function formatUserPrompt(request: ProviderGenerationRequest): string {
  const evidence = request.evidence
    .map(({ reference, evidence: text }) => `[${reference}] ${text}`)
    .join("\n\n");
  return `Question:\n${request.query}\n\nEvidence:\n${evidence}`;
}