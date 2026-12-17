export async function loadWebLLMRuntime(): Promise<typeof import("@mlc-ai/web-llm")> {
  return import("@mlc-ai/web-llm");
}