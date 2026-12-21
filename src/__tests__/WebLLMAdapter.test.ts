import { afterEach, describe, expect, it, vi } from "vitest";
import { FAQSource, SmartAIGateway, WebLLMAdapter } from "../index.js";
import { loadWebLLMRuntime } from "../providers/webLLMRuntime.js";

vi.mock("../providers/webLLMRuntime.js", () => ({ loadWebLLMRuntime: vi.fn() }));

describe("WebLLMAdapter", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("constructs a local provider without loading a model or accessing WebGPU", () => {
    const adapter = new WebLLMAdapter({ model: "model-id", onProgress: vi.fn() });
    expect(adapter).toMatchObject({ provider: "webllm", providerType: "local", model: "model-id", metadata: {} });
    expect(Object.isFrozen(adapter.metadata)).toBe(true);
    expect(loadWebLLMRuntime).not.toHaveBeenCalled();
  });

  it("rejects missing and blank model identifiers", () => {
    expect(() => new WebLLMAdapter({ model: " " })).toThrow("WebLLM model must be a non-empty string.");
    expect(() => new WebLLMAdapter({ model: "" })).toThrow(TypeError);
  });

  it("rejects missing, denied, and null WebGPU before loading the runtime", async () => {
    const adapter = new WebLLMAdapter({ model: "model-id" });
    vi.stubGlobal("navigator", {});
    await expect(adapter.initialize()).rejects.toThrow("WebGPU is unavailable");
    vi.stubGlobal("navigator", { gpu: { requestAdapter: vi.fn().mockRejectedValue(new Error("private detail")) } });
    await expect(adapter.initialize()).rejects.toThrow("WebGPU adapter access failed");
    vi.stubGlobal("navigator", { gpu: { requestAdapter: vi.fn().mockResolvedValue(null) } });
    await expect(adapter.initialize()).rejects.toThrow("No WebGPU adapter");
    expect(loadWebLLMRuntime).not.toHaveBeenCalled();
  });

  it("shares initialization, sanitizes progress and reuses the loaded engine", async () => {
    vi.stubGlobal("navigator", { gpu: { requestAdapter: vi.fn().mockResolvedValue({}) } });
    const progress = vi.fn(() => { throw new Error("consumer callback"); });
    const engine = {};
    const createEngine = vi.fn(async (_model, config) => {
      config.initProgressCallback({ progress: 0.4, text: "private detail", timeElapsed: 10 });
      return engine;
    });
    vi.mocked(loadWebLLMRuntime).mockResolvedValue({
      prebuiltAppConfig: { model_list: [{ model_id: "model-id" }] },
      CreateMLCEngine: createEngine,
    } as unknown as Awaited<ReturnType<typeof loadWebLLMRuntime>>);
    const adapter = new WebLLMAdapter({ model: "model-id", onProgress: progress });
    const first = adapter.initialize();
    expect(adapter.initialize()).toBe(first);
    await Promise.all([first, adapter.initialize()]);
    await adapter.initialize();
    expect(createEngine).toHaveBeenCalledOnce();
    expect(progress).toHaveBeenCalledWith({ progress: 0.4 });
  });

  it("rejects unsupported models and retries failed initialization", async () => {
    vi.stubGlobal("navigator", { gpu: { requestAdapter: vi.fn().mockResolvedValue({}) } });
    const createEngine = vi.fn().mockRejectedValueOnce(new Error("private network detail")).mockResolvedValue({});
    vi.mocked(loadWebLLMRuntime).mockResolvedValue({
      prebuiltAppConfig: { model_list: [{ model_id: "model-id" }] },
      CreateMLCEngine: createEngine,
    } as unknown as Awaited<ReturnType<typeof loadWebLLMRuntime>>);
    await expect(new WebLLMAdapter({ model: "unknown" }).initialize()).rejects.toThrow("unsupported");
    expect(createEngine).not.toHaveBeenCalled();
    const adapter = new WebLLMAdapter({ model: "model-id" });
    await expect(adapter.initialize()).rejects.toThrow("WebLLM model initialization failed");
    await expect(adapter.initialize()).resolves.toBeUndefined();
    expect(createEngine).toHaveBeenCalledTimes(2);
  });

  it("joins an in-flight load when generation is requested", async () => {
    vi.stubGlobal("navigator", { gpu: { requestAdapter: vi.fn().mockResolvedValue({}) } });
    const createEngine = vi.fn().mockResolvedValue({
      chat: { completions: { create: vi.fn().mockResolvedValue({ choices: [{ message: { content: "answer" } }] }) } },
    });
    vi.mocked(loadWebLLMRuntime).mockResolvedValue({
      prebuiltAppConfig: { model_list: [{ model_id: "model-id" }] },
      CreateMLCEngine: createEngine,
    } as unknown as Awaited<ReturnType<typeof loadWebLLMRuntime>>);
    const adapter = new WebLLMAdapter({ model: "model-id" });
    const initialization = adapter.initialize();
    const generation = adapter.generate({
      query: "question",
      evidence: [],
      execution: { mode: "local-ai", timeoutMs: 3000 },
    });
    await expect(initialization).resolves.toBeUndefined();
    await expect(generation).resolves.toMatchObject({ answer: "answer" });
    expect(createEngine).toHaveBeenCalledOnce();
  });

  it("generates from ordered evidence and forwards generation settings", async () => {
    vi.stubGlobal("navigator", { gpu: { requestAdapter: vi.fn().mockResolvedValue({}) } });
    const create = vi.fn().mockResolvedValue({ choices: [{ message: { content: "Grounded answer" } }] });
    vi.mocked(loadWebLLMRuntime).mockResolvedValue({
      prebuiltAppConfig: { model_list: [{ model_id: "model-id" }] },
      CreateMLCEngine: vi.fn().mockResolvedValue({ chat: { completions: { create } } }),
    } as unknown as Awaited<ReturnType<typeof loadWebLLMRuntime>>);
    const adapter = new WebLLMAdapter({ model: "model-id" });
    const evidence = ["first", "second"].map((text, index) => ({
      reference: `ref${index}`, evidence: text, sourceName: "source", documentId: text,
      sourceRank: index + 1, contextRank: index + 1, score: 0.5, confidence: 0.75,
    }));
    await expect(adapter.generate({ query: "question", evidence, execution: {
      mode: "local-ai", timeoutMs: 3000, temperature: 0.3, maxTokens: 42,
    } })).resolves.toEqual({ answer: "Grounded answer", provider: "webllm", providerType: "local", model: "model-id" });
    expect(create).toHaveBeenCalledWith({
      model: "model-id", stream: false, temperature: 0.3, max_tokens: 42,
      messages: [
        { role: "system", content: "Answer using only the supplied evidence. If it is insufficient, say so. Do not invent citations. When giving instructions, address the user directly as 'you' rather than speaking as the user." },
        { role: "user", content: "Question:\nquestion\n\nEvidence:\n[ref0] first\n\n[ref1] second" },
      ],
    });
    for (const response of [{ choices: [] }, { choices: [{ message: { content: "  " } }] }, { choices: [{ message: { content: 42 } }] }]) {
      create.mockResolvedValueOnce(response);
      await expect(adapter.generate({ query: "question", evidence, execution: { mode: "local-ai", timeoutMs: 3000 } })).rejects.toThrow("invalid response");
    }
    create.mockRejectedValueOnce(new Error("private evidence"));
    await expect(adapter.generate({ query: "question", evidence, execution: { mode: "local-ai", timeoutMs: 3000 } })).rejects.toThrow("WebLLM generation failed");
  });

  it("rejects an already-aborted request before model initialization", async () => {
    const controller = new AbortController();
    controller.abort();
    const adapter = new WebLLMAdapter({ model: "model-id" });
    await expect(adapter.generate({ query: "question", evidence: [], execution: {
      mode: "local-ai", timeoutMs: 3000, signal: controller.signal,
    } })).rejects.toMatchObject({ name: "AbortError" });
    expect(loadWebLLMRuntime).not.toHaveBeenCalled();
  });

  it("aborts a waiting caller without canceling shared initialization", async () => {
    vi.stubGlobal("navigator", { gpu: { requestAdapter: vi.fn().mockResolvedValue({}) } });
    let finishLoad!: (value: unknown) => void;
    const create = vi.fn().mockResolvedValue({ choices: [{ message: { content: "other answer" } }] });
    const createEngine = vi.fn(() => new Promise((resolve) => { finishLoad = resolve; }));
    vi.mocked(loadWebLLMRuntime).mockResolvedValue({
      prebuiltAppConfig: { model_list: [{ model_id: "model-id" }] }, CreateMLCEngine: createEngine,
    } as unknown as Awaited<ReturnType<typeof loadWebLLMRuntime>>);
    const adapter = new WebLLMAdapter({ model: "model-id" });
    const controller = new AbortController();
    const canceled = adapter.generate({ query: "canceled", evidence: [], execution: {
      mode: "local-ai", timeoutMs: 3000, signal: controller.signal,
    } });
    const other = adapter.generate({ query: "other", evidence: [], execution: { mode: "local-ai", timeoutMs: 3000 } });
    await vi.waitFor(() => expect(createEngine).toHaveBeenCalledOnce());
    controller.abort();
    await expect(canceled).rejects.toMatchObject({ name: "AbortError" });
    finishLoad({ chat: { completions: { create } } });
    await expect(other).resolves.toMatchObject({ answer: "other answer" });
    expect(create).toHaveBeenCalledOnce();
    expect(JSON.stringify(create.mock.calls[0])).not.toContain("canceled");
  });

  it("isolates active and queued requests when either is aborted", async () => {
    vi.stubGlobal("navigator", { gpu: { requestAdapter: vi.fn().mockResolvedValue({}) } });
    let finishFirst!: (value: unknown) => void;
    const create = vi.fn()
      .mockImplementationOnce(() => new Promise((resolve) => { finishFirst = resolve; }))
      .mockResolvedValue({ choices: [{ message: { content: "third answer" } }] });
    vi.mocked(loadWebLLMRuntime).mockResolvedValue({
      prebuiltAppConfig: { model_list: [{ model_id: "model-id" }] },
      CreateMLCEngine: vi.fn().mockResolvedValue({ chat: { completions: { create } } }),
    } as unknown as Awaited<ReturnType<typeof loadWebLLMRuntime>>);
    const adapter = new WebLLMAdapter({ model: "model-id" });
    const firstController = new AbortController();
    const queuedController = new AbortController();
    const first = adapter.generate({ query: "first secret", evidence: [], execution: { mode: "local-ai", timeoutMs: 3000, signal: firstController.signal } });
    await vi.waitFor(() => expect(create).toHaveBeenCalledOnce());
    const queued = adapter.generate({ query: "queued secret", evidence: [], execution: { mode: "local-ai", timeoutMs: 3000, signal: queuedController.signal } });
    const third = adapter.generate({ query: "third question", evidence: [], execution: { mode: "local-ai", timeoutMs: 3000 } });
    firstController.abort();
    queuedController.abort();
    await expect(first).rejects.toMatchObject({ name: "AbortError" });
    await expect(queued).rejects.toMatchObject({ name: "AbortError" });
    expect(create).toHaveBeenCalledOnce();
    finishFirst({ choices: [{ message: { content: "late answer" } }] });
    await expect(third).resolves.toMatchObject({ answer: "third answer" });
    expect(create).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(create.mock.calls[1])).toContain("third question");
    expect(JSON.stringify(create.mock.calls[1])).not.toContain("secret");
  });
});

describe("WebLLM gateway integration", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  function source(queryVector: number[] = [0, 1]) {
    return new FAQSource({
      entries: [{ question: "faq question", answer: "Retrieved answer." }],
      embeddingService: {
        async initialize() {},
        async getEmbedding(text) { return text === "faq question" ? [1, 0] : queryVector; },
      },
    });
  }

  it("generates from gateway-packaged retrieval context with model and evidence provenance", async () => {
    vi.stubGlobal("navigator", { gpu: { requestAdapter: vi.fn().mockResolvedValue({}) } });
    const create = vi.fn().mockResolvedValue({ choices: [{ message: { content: "Grounded answer" } }] });
    vi.mocked(loadWebLLMRuntime).mockResolvedValue({
      prebuiltAppConfig: { model_list: [{ model_id: "model-id" }] },
      CreateMLCEngine: vi.fn().mockResolvedValue({ chat: { completions: { create } } }),
    } as unknown as Awaited<ReturnType<typeof loadWebLLMRuntime>>);
    const gateway = new SmartAIGateway({ sources: [source()], executionMode: "local-ai", providers: [new WebLLMAdapter({ model: "model-id" })] });
    await expect(gateway.ask("weak query")).resolves.toMatchObject({
      answer: "Grounded answer", source: "llm", confidence: 0.5,
      generation: { outcome: "success", provider: "webllm", providerType: "local", model: "model-id", evidenceReferences: ["FAQSource:faq%3A0"] },
    });
    expect(JSON.stringify(create.mock.calls[0])).toContain("[FAQSource:faq%3A0] Retrieved answer.");
  });

  it("does not load the model for retrieval-only, strong matches, or empty context", async () => {
    const adapter = new WebLLMAdapter({ model: "model-id" });
    const retrievalOnly = new SmartAIGateway({ sources: [source()], providers: [adapter] });
    const strong = new SmartAIGateway({ sources: [source([1, 0])], executionMode: "local-ai", providers: [adapter] });
    const noContext = new SmartAIGateway({
      sources: [{ async initialize() {}, async search() { return { answer: "weak", confidence: 0.5 }; }, getName() { return "plain"; } }],
      executionMode: "local-ai", providers: [adapter],
    });
    await expect(retrievalOnly.ask("query")).resolves.toMatchObject({ source: "llm", answer: "" });
    await expect(strong.ask("query")).resolves.toMatchObject({ source: "local" });
    await expect(noContext.ask("query")).resolves.toMatchObject({ generation: { attempted: false } });
    expect(loadWebLLMRuntime).not.toHaveBeenCalled();
  });

  it("times out loading and falls back only to local providers", async () => {
    vi.stubGlobal("navigator", { gpu: { requestAdapter: vi.fn().mockResolvedValue({}) } });
    let finishLoad!: (value: unknown) => void;
    const create = vi.fn().mockResolvedValue({ choices: [{ message: { content: "late" } }] });
    vi.mocked(loadWebLLMRuntime).mockResolvedValue({
      prebuiltAppConfig: { model_list: [{ model_id: "model-id" }] },
      CreateMLCEngine: vi.fn(() => new Promise((resolve) => { finishLoad = resolve; })),
    } as unknown as Awaited<ReturnType<typeof loadWebLLMRuntime>>);
    const remote = { provider: "remote", providerType: "remote" as const, metadata: {}, generate: vi.fn() };
    const local = { provider: "local-fallback", providerType: "local" as const, metadata: {}, generate: vi.fn(async () => ({ answer: "fallback", provider: "local-fallback", providerType: "local" as const })) };
    const adapter = new WebLLMAdapter({ model: "model-id" });
    const gateway = new SmartAIGateway({ sources: [source()], executionMode: "local-ai", generation: { timeoutMs: 20 }, providers: [adapter, remote, local] });
    await expect(gateway.ask("query")).resolves.toMatchObject({ answer: "fallback", generation: { attempts: [
      { provider: "webllm", outcome: "timeout" }, { provider: "local-fallback", outcome: "success" },
    ] } });
    expect(remote.generate).not.toHaveBeenCalled();
    finishLoad({ chat: { completions: { create } } });
    await adapter.initialize();
    expect(create).not.toHaveBeenCalled();
  });

  it("falls back after WebGPU failure without invoking a remote provider in local-ai mode", async () => {
    vi.stubGlobal("navigator", {});
    const remote = { provider: "remote", providerType: "remote" as const, metadata: {}, generate: vi.fn() };
    const gateway = new SmartAIGateway({ sources: [source()], executionMode: "local-ai", providers: [new WebLLMAdapter({ model: "model-id" }), remote] });
    await expect(gateway.ask("query")).resolves.toMatchObject({ answer: "", generation: { outcome: "failure", attempts: [{ provider: "webllm", outcome: "provider_error" }] } });
    expect(remote.generate).not.toHaveBeenCalled();
  });
});