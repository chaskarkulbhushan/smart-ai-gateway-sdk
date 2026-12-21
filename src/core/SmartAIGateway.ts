import type {
  AnswerStrategy,
  SmartAIGatewayOptions,
} from "../models/SmartAIGatewayOptions.js";
import type {
  AskResult,
  GeneratedAnswerMetadata,
  ProviderAttemptMetadata,
} from "../models/AskResult.js";
import type { KnowledgeSource } from "../sources/KnowledgeSource.js";
import type { GatewayMetrics } from "../analytics/GatewayMetrics.js";
import { MetricsCollector } from "../analytics/MetricsCollector.js";
import { collectRetrievalContext } from "../retrieval/RetrievalContextCollector.js";
import type { RetrievalContext } from "../retrieval/RetrievalContextTypes.js";
import type {
  GatewayExecutionMode,
  ProviderAdapter,
  ProviderExecutionConfig,
  ProviderGenerationSettings,
} from "../providers/ProviderAdapter.js";
import { packageRetrievalContext } from "../providers/packageRetrievalContext.js";
import { selectEligibleProviders } from "../providers/selectEligibleProviders.js";
import { Router } from "./Router.js";

const DEFAULT_THRESHOLD = 0.85;
const DEFAULT_GENERATION_TIMEOUT_MS = 30_000;
const DEFAULT_GENERATION_CONTEXT_LIMIT = 5;

/** Validates gateway configuration and initializes its registered sources. */
export class SmartAIGateway {
  /** The validated confidence threshold reserved for future routing behavior. */
  readonly threshold: number;

  /** The validated cost estimate reserved for future metrics behavior. */
  readonly estimatedLlmCostPerCall: number;

  /** Registered source plugins. */
  readonly sources: readonly KnowledgeSource[];

  /** Selected generation policy; defaults to retrieval-only. */
  readonly executionMode: GatewayExecutionMode;

  /** Explicitly configured provider adapters. */
  readonly providers: readonly ProviderAdapter[];

  /** Validated generation settings. */
  readonly generationSettings: ProviderGenerationSettings;

  /** Validated answer-generation strategy. */
  readonly answerStrategy: AnswerStrategy;

  /** Validated retrieval-context evidence selection settings. */
  readonly retrievalContextSettings: Readonly<{
    topK: number;
    minConfidence?: number;
  }>;

  private readonly router: Router;
  private readonly metricsCollector: MetricsCollector;
  private initialized = false;
  private initializationPromise: Promise<void> | undefined;

  /**
   * Create a gateway configured with at least one source.
   * @param options Gateway configuration.
   * @throws {TypeError} When options or sources are missing or sources is not an array.
   * @throws {RangeError} When a numeric option is outside its supported range.
   */
  constructor(options: SmartAIGatewayOptions) {
    if (!options || !Array.isArray(options.sources)) {
      throw new TypeError("SmartAIGateway requires a sources array.");
    }
    if (options.sources.length === 0) {
      throw new RangeError("SmartAIGateway requires at least one source.");
    }

    const answerStrategy = options.answerStrategy;
    if (answerStrategy !== undefined) {
      if (typeof answerStrategy !== "string") {
        throw new TypeError("answerStrategy must be retrieval-first or generate-first.");
      }
      if (answerStrategy !== "retrieval-first" && answerStrategy !== "generate-first") {
        throw new RangeError("answerStrategy must be retrieval-first or generate-first.");
      }
    }

    const threshold = options.threshold ?? DEFAULT_THRESHOLD;
    if (!Number.isFinite(threshold) || threshold < 0 || threshold > 1) {
      throw new RangeError("threshold must be a finite number between 0 and 1.");
    }

    const estimatedLlmCostPerCall = options.estimatedLlmCostPerCall ?? 0;
    if (!Number.isFinite(estimatedLlmCostPerCall) || estimatedLlmCostPerCall < 0) {
      throw new RangeError(
        "estimatedLlmCostPerCall must be a finite non-negative number.",
      );
    }

    const executionMode = options.executionMode ?? "retrieval-only";
    if (!isExecutionMode(executionMode)) {
      throw new TypeError("executionMode must be retrieval-only, local-ai, or hybrid.");
    }
    if (options.providers !== undefined && !Array.isArray(options.providers)) {
      throw new TypeError("providers must be an array when provided.");
    }
    const providers = options.providers ?? [];
    for (const provider of providers) {
      if (
        !provider ||
        typeof provider.provider !== "string" ||
        provider.provider.length === 0 ||
        (provider.providerType !== "local" && provider.providerType !== "remote") ||
        typeof provider.generate !== "function" ||
        !provider.metadata ||
        typeof provider.metadata !== "object"
      ) {
        throw new TypeError("Each provider must declare identity, type, metadata, and generate().");
      }
    }

    const generation = options.generation ?? {};
    const timeoutMs = generation.timeoutMs ?? DEFAULT_GENERATION_TIMEOUT_MS;
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
      throw new RangeError("generation.timeoutMs must be a finite positive number.");
    }
    if (
      generation.temperature !== undefined &&
      (!Number.isFinite(generation.temperature) || generation.temperature < 0 || generation.temperature > 2)
    ) {
      throw new RangeError("generation.temperature must be between 0 and 2.");
    }
    if (
      generation.maxTokens !== undefined &&
      (!Number.isInteger(generation.maxTokens) || generation.maxTokens <= 0)
    ) {
      throw new RangeError("generation.maxTokens must be a positive integer.");
    }

    const retrievalContext = options.retrievalContext;
    if (
      retrievalContext !== undefined &&
      (retrievalContext === null || typeof retrievalContext !== "object" || Array.isArray(retrievalContext))
    ) {
      throw new TypeError("retrievalContext must be an object when provided.");
    }
    const configuredRetrievalContextTopK = retrievalContext?.topK;
    const retrievalContextTopK = configuredRetrievalContextTopK ?? DEFAULT_GENERATION_CONTEXT_LIMIT;
    if (
      configuredRetrievalContextTopK !== undefined &&
      (
        typeof configuredRetrievalContextTopK !== "number" ||
        !Number.isFinite(configuredRetrievalContextTopK) ||
        !Number.isInteger(configuredRetrievalContextTopK) ||
        configuredRetrievalContextTopK <= 0
      )
    ) {
      throw new RangeError("retrievalContext.topK must be a finite positive integer.");
    }
    const retrievalContextMinConfidence = retrievalContext?.minConfidence;
    if (
      retrievalContextMinConfidence !== undefined &&
      (
        typeof retrievalContextMinConfidence !== "number" ||
        !Number.isFinite(retrievalContextMinConfidence) ||
        retrievalContextMinConfidence < 0 ||
        retrievalContextMinConfidence > 1
      )
    ) {
      throw new RangeError("retrievalContext.minConfidence must be a finite number between 0 and 1.");
    }

    this.answerStrategy = answerStrategy ?? "retrieval-first";
    this.threshold = threshold;
    this.estimatedLlmCostPerCall = estimatedLlmCostPerCall;
    this.sources = Object.freeze([...options.sources]);
    this.executionMode = executionMode;
    this.providers = Object.freeze([...providers]);
    this.generationSettings = Object.freeze({ ...generation, timeoutMs });
    this.retrievalContextSettings = Object.freeze({
      topK: retrievalContextTopK,
      ...(retrievalContextMinConfidence === undefined
        ? {}
        : { minConfidence: retrievalContextMinConfidence }),
    });
    this.router = new Router([...this.sources]);
    this.metricsCollector = new MetricsCollector(this.estimatedLlmCostPerCall);
  }

  /**
   * Initialize all registered sources in parallel. Concurrent callers share the same run.
   * A rejected run clears its cached state so a later call can retry.
   */
  initialize(): Promise<void> {
    if (this.initialized) {
      return Promise.resolve();
    }

    if (this.initializationPromise) {
      return this.initializationPromise;
    }

    let initialization: Promise<void>;
    initialization = Promise.all(
      this.sources.map((source) => source.initialize()),
    )
      .then(() => {
        this.initialized = true;
      })
      .catch((error: unknown) => {
        if (this.initializationPromise === initialization) {
          this.initializationPromise = undefined;
        }
        throw error;
      });

    this.initializationPromise = initialization;
    return initialization;
  }

  /**
   * Retrieve ranked evidence from all context-capable registered sources.
   * @param query Query to search across registered sources.
   * @param limit Maximum total number of matches to return.
   */
  retrieveContext(query: string, limit?: number): Promise<RetrievalContext> {
    const effectiveLimit = limit ?? this.retrievalContextSettings.topK;
    return collectRetrievalContext(
      this.sources,
      query,
      effectiveLimit,
      this.retrievalContextSettings.minConfidence,
    );
  }

  /**
   * Search local sources and return either the best local answer or an escalation decision.
   * @param question Question to route through the registered sources.
   */
  async ask(question: string): Promise<AskResult> {
    const startedAt = globalThis.performance.now();
    await this.initialize();
    const routedResult = await this.router.search(question);

    if (routedResult === null) {
      if (this.answerStrategy === "generate-first" && this.executionMode !== "retrieval-only") {
        const providers = selectEligibleProviders(this.executionMode, this.providers);
        if (providers.length > 0) {
          const context = await this.retrieveContext(question);
          return this.generateOrEscalate(question, 0, "No local answer found", startedAt, context);
        }
      }
      return this.generateOrEscalate(question, 0, "No local answer found", startedAt);
    }

    if (
      this.answerStrategy === "generate-first" &&
      this.executionMode !== "retrieval-only" &&
      routedResult.result.confidence < this.threshold
    ) {
      const providers = selectEligibleProviders(this.executionMode, this.providers);
      if (providers.length > 0) {
        const context = await this.retrieveContext(question);
        return this.generateOrEscalate(
          question,
          routedResult.result.confidence,
          "Best result below threshold",
          startedAt,
          context,
        );
      }
      return this.generateOrEscalate(
        question,
        routedResult.result.confidence,
        "Best result below threshold",
        startedAt,
      );
    }

    if (
      this.answerStrategy === "generate-first" &&
      this.executionMode !== "retrieval-only"
    ) {
      const providers = selectEligibleProviders(this.executionMode, this.providers);
      if (providers.length > 0) {
        const context = await this.retrieveContext(question);
        if (context.matches.length > 0) {
          return this.generateOrEscalate(
            question,
            routedResult.result.confidence,
            "Generated answer",
            startedAt,
            context,
          );
        }
      }
    }

    if (routedResult.result.confidence >= this.threshold) {
      const processingTimeMs = Math.max(
        0,
        globalThis.performance.now() - startedAt,
      );
      this.metricsCollector.recordLocalAnswer(processingTimeMs);
      return {
        answer: routedResult.result.answer,
        source: "local",
        confidence: routedResult.result.confidence,
        matchedSource: routedResult.sourceName,
        reason: "Matched local source",
        processingTimeMs,
      };
    }

    return this.generateOrEscalate(
      question,
      routedResult.result.confidence,
      "Best result below threshold",
      startedAt,
    );
  }

  /** Return an immutable snapshot of metrics for this gateway instance. */
  getMetrics(): GatewayMetrics {
    return this.metricsCollector.getMetrics();
  }

  private async generateOrEscalate(
    query: string,
    escalationConfidence: number,
    reason: string,
    startedAt: number,
    preCollectedContext?: RetrievalContext,
  ): Promise<AskResult> {
    let generation: GeneratedAnswerMetadata | undefined;
    if (this.executionMode !== "retrieval-only") {
      generation = {
        executionMode: this.executionMode,
        attempted: false,
        outcome: "not_attempted",
      };
      const providers = selectEligibleProviders(this.executionMode, this.providers);
      if (providers.length > 0) {
        const context = preCollectedContext ?? await this.retrieveContext(query);
        if (context.matches.length > 0) {
          const strongestConfidence = Math.max(
            ...context.matches.map((match) => match.confidence),
          );
          const confidence = strongestConfidence;
          const request = packageRetrievalContext(context, {
            mode: this.executionMode,
            timeoutMs: this.generationSettings.timeoutMs ?? DEFAULT_GENERATION_TIMEOUT_MS,
            ...(this.generationSettings.temperature === undefined
              ? {}
              : { temperature: this.generationSettings.temperature }),
            ...(this.generationSettings.maxTokens === undefined
              ? {}
              : { maxTokens: this.generationSettings.maxTokens }),
          });
          generation = {
            executionMode: this.executionMode,
            attempted: true,
            outcome: "failure",
            attempts: [],
            evidenceReferences: request.evidence.map(({ reference }) => reference),
          };
          const attempts: ProviderAttemptMetadata[] = [];

          for (const provider of providers) {
            try {
              const result = await this.generateWithTimeout(provider, request);
              if (
                typeof result.answer !== "string" ||
                result.answer.trim().length === 0 ||
                result.provider !== provider.provider ||
                result.providerType !== provider.providerType
              ) {
                attempts.push({
                  provider: provider.provider,
                  providerType: provider.providerType,
                  outcome: "invalid_response",
                });
                continue;
              }

              attempts.push({
                provider: provider.provider,
                providerType: provider.providerType,
                outcome: "success",
              });
              const model = result.model ?? provider.model;
              generation = {
                executionMode: this.executionMode,
                attempted: true,
                outcome: "success",
                attempts: Object.freeze([...attempts]),
                provider: provider.provider,
                providerType: provider.providerType,
                ...(model === undefined ? {} : { model }),
                evidenceReferences: request.evidence.map(({ reference }) => reference),
              };
              const processingTimeMs = Math.max(
                0,
                globalThis.performance.now() - startedAt,
              );
              this.metricsCollector.recordEscalation(processingTimeMs);
              return {
                answer: result.answer,
                source: "llm",
                confidence,
                reason: "Generated answer",
                processingTimeMs,
                generation,
              };
            } catch (error) {
              attempts.push({
                provider: provider.provider,
                providerType: provider.providerType,
                outcome: error instanceof ProviderTimeoutError ? "timeout" : "provider_error",
              });
            }
          }
          generation = {
            executionMode: this.executionMode,
            attempted: true,
            outcome: "failure",
            attempts: Object.freeze([...attempts]),
            evidenceReferences: request.evidence.map(({ reference }) => reference),
          };
        }
      }
    }

    const processingTimeMs = Math.max(
      0,
      globalThis.performance.now() - startedAt,
    );
    this.metricsCollector.recordEscalation(processingTimeMs);
    return {
      answer: "",
      source: "llm",
      confidence: escalationConfidence,
      reason,
      processingTimeMs,
      ...(generation === undefined ? {} : { generation }),
    };
  }

  private async generateWithTimeout(
    provider: ProviderAdapter,
    request: ReturnType<typeof packageRetrievalContext>,
  ) {
    const controller = new AbortController();
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const timeoutMs = request.execution.timeoutMs;
    const execution: ProviderExecutionConfig = {
      ...request.execution,
      signal: controller.signal,
    };
    const providerRequest = Object.freeze({ ...request, execution: Object.freeze(execution) });
    const timeoutPromise = new Promise<never>((_, reject) => {
      timeout = setTimeout(() => {
        reject(new ProviderTimeoutError());
        controller.abort();
      }, timeoutMs);
    });

    try {
      return await Promise.race([provider.generate(providerRequest), timeoutPromise]);
    } finally {
      if (timeout !== undefined) {
        clearTimeout(timeout);
      }
    }
  }
}

class ProviderTimeoutError extends Error {
  constructor() {
    super("Provider request timed out.");
    this.name = "ProviderTimeoutError";
  }
}

function isExecutionMode(value: string): value is GatewayExecutionMode {
  return value === "retrieval-only" || value === "local-ai" || value === "hybrid";
}