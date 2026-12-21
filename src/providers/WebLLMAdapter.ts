import type {
  ProviderAdapter,
  ProviderGenerationRequest,
  ProviderGenerationResult,
} from "./ProviderAdapter.js";
import { loadWebLLMRuntime } from "./webLLMRuntime.js";

type WebLLMEngine = Awaited<ReturnType<typeof import("@mlc-ai/web-llm").CreateMLCEngine>>;

export interface WebLLMInitializationProgress {
  readonly progress: number;
}

export interface WebLLMAdapterOptions {
  readonly model: string;
  readonly onProgress?: (progress: WebLLMInitializationProgress) => void;
}

export class WebLLMAdapter implements ProviderAdapter {
  readonly provider = "webllm";
  readonly providerType = "local" as const;
  readonly model: string;
  readonly metadata: Readonly<Record<string, unknown>> = Object.freeze({});
  private readonly onProgress: WebLLMAdapterOptions["onProgress"];
  private engine: WebLLMEngine | undefined;
  private initializationPromise: Promise<void> | undefined;
  private generationQueue: Promise<void> = Promise.resolve();

  constructor(options: WebLLMAdapterOptions) {
    if (!options || typeof options.model !== "string" || options.model.trim().length === 0) {
      throw new TypeError("WebLLM model must be a non-empty string.");
    }
    this.model = options.model;
    this.onProgress = options.onProgress;
  }

  initialize(): Promise<void> {
    if (this.engine) return Promise.resolve();
    if (this.initializationPromise) return this.initializationPromise;

    const initialization = this.initializeEngine().catch((error: unknown) => {
      if (this.initializationPromise === initialization) this.initializationPromise = undefined;
      throw error;
    });
    this.initializationPromise = initialization;
    return initialization;
  }

  private async initializeEngine(): Promise<void> {
    const navigator = globalThis.navigator as Navigator & {
      gpu?: { requestAdapter(): Promise<unknown | null> };
    } | undefined;
    if (!navigator?.gpu || typeof navigator.gpu.requestAdapter !== "function") {
      throw new Error("WebGPU is unavailable. Use a supported browser in a secure context.");
    }
    let adapter: unknown;
    try {
      adapter = await navigator.gpu.requestAdapter();
    } catch {
      throw new Error("WebGPU adapter access failed. Check browser and GPU settings.");
    }
    if (!adapter) {
      throw new Error("No WebGPU adapter is available. Check browser and GPU settings.");
    }

    let runtime: Awaited<ReturnType<typeof loadWebLLMRuntime>>;
    try {
      runtime = await loadWebLLMRuntime();
    } catch {
      throw new Error("WebLLM runtime could not be loaded. Check the package installation.");
    }
    if (!runtime.prebuiltAppConfig.model_list.some(({ model_id }) => model_id === this.model)) {
      throw new Error("WebLLM model is unsupported. Choose a model from the supported WebLLM model list.");
    }
    try {
      this.engine = await runtime.CreateMLCEngine(this.model, {
        initProgressCallback: ({ progress }) => {
          if (typeof progress !== "number" || !Number.isFinite(progress)) return;
          try {
            this.onProgress?.(Object.freeze({ progress: Math.max(0, Math.min(1, progress)) }));
          } catch {
            return;
          }
        },
      });
    } catch {
      throw new Error("WebLLM model initialization failed. Check model access, network, storage, and GPU memory, then retry.");
    }
  }

  generate(request: ProviderGenerationRequest): Promise<ProviderGenerationResult> {
    const signal = request.execution.signal;
    if (signal?.aborted) return Promise.reject(abortError());
    return withAbort(this.enqueueGeneration(request), signal);
  }

  private async enqueueGeneration(request: ProviderGenerationRequest): Promise<ProviderGenerationResult> {
    await this.initialize();
    if (request.execution.signal?.aborted) throw abortError();
    const generation = this.generationQueue.then(() => {
      if (request.execution.signal?.aborted) throw abortError();
      return this.generateWithEngine(request);
    });
    this.generationQueue = generation.then(() => undefined, () => undefined);
    return generation;
  }

  private async generateWithEngine(request: ProviderGenerationRequest): Promise<ProviderGenerationResult> {
    const evidence = request.evidence
      .map(({ reference, evidence: text }) => `[${reference}] ${text}`)
      .join("\n\n");
    let response: Awaited<ReturnType<WebLLMEngine["chatCompletion"]>>;
    try {
      response = await this.engine!.chat.completions.create({
        model: this.model,
        stream: false,
        messages: [
          {
            role: "system",
            content: "Answer using only the supplied evidence. If it is insufficient, say so. Do not invent citations. When giving instructions, address the user directly as 'you' rather than speaking as the user.",
          },
          { role: "user", content: `Question:\n${request.query}\n\nEvidence:\n${evidence}` },
        ],
        ...(request.execution.temperature === undefined ? {} : { temperature: request.execution.temperature }),
        ...(request.execution.maxTokens === undefined ? {} : { max_tokens: request.execution.maxTokens }),
      });
    } catch {
      throw new Error("WebLLM generation failed. Check model and GPU availability.");
    }
    const answer = response.choices?.[0]?.message?.content;
    if (typeof answer !== "string" || answer.trim().length === 0) {
      throw new Error("WebLLM returned an invalid response.");
    }
    return { answer, provider: this.provider, providerType: this.providerType, model: this.model };
  }
}

function abortError(): Error {
  const error = new Error("WebLLM generation was aborted.");
  error.name = "AbortError";
  return error;
}

function withAbort<T>(operation: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
  if (!signal) return operation;
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      signal.removeEventListener("abort", onAbort);
      reject(abortError());
    };
    signal.addEventListener("abort", onAbort, { once: true });
    if (signal.aborted) onAbort();
    operation.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener("abort", onAbort);
        reject(error);
      },
    );
  });
}