import type {
  ModelChoice,
  ThinkingLevel,
} from "@earendil-works/pi-roam/v1/harness";
import type { ProviderRows } from "@earendil-works/pi-roam/v1/providers";

const SHORT_LEVELS: Readonly<Record<ThinkingLevel, string>> = {
  off: "off",
  minimal: "min",
  low: "low",
  medium: "med",
  high: "hig",
  xhigh: "xhi",
  max: "max",
};

export type ModelName = { readonly model: string; readonly thinking: string };

export function modelName(
  choice: ModelChoice,
  providers: readonly ProviderRows[],
): ModelName {
  const provider = providers.find((row) => row.provider === choice.provider);
  const info = provider?.models.find((row) => row.model === choice.model);
  const qualified = choice.model.includes("/") || provider === undefined;
  return {
    model: qualified
      ? choice.model
      : `${provider.providerName}/${choice.model}`,
    thinking: info?.reasoning ? `:${SHORT_LEVELS[choice.thinking]}` : "",
  };
}
