import type {
  GatewayExecutionMode,
  ProviderAdapter,
} from "./ProviderAdapter.js";

export function selectEligibleProviders(
  mode: GatewayExecutionMode,
  providers: readonly ProviderAdapter[],
): readonly ProviderAdapter[] {
  if (mode === "retrieval-only") {
    return [];
  }

  if (mode === "local-ai") {
    return providers.filter((provider) => provider.providerType === "local");
  }

  return [
    ...providers.filter((provider) => provider.providerType === "local"),
    ...providers.filter((provider) => provider.providerType === "remote"),
  ];
}