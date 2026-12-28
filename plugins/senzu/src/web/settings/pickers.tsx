import {
  PreferenceChoice,
  type PreferenceControlProps,
  usePreference,
} from "@earendil-works/pi-roam/v1/web/preferences";
import {
  DARK_VARIANTS,
  Dark,
  LIGHT_VARIANTS,
  Light,
} from "../../palettes/variants.ts";

const DARK_OPTIONS = DARK_VARIANTS.map(({ key, name }) => ({
  value: key,
  label: name,
}));
const LIGHT_OPTIONS = LIGHT_VARIANTS.map(({ key, name }) => ({
  value: key,
  label: name,
}));

export function DarkPicker(named: PreferenceControlProps) {
  const [variant, pick] = usePreference(Dark);
  return (
    <PreferenceChoice
      onPick={pick}
      options={DARK_OPTIONS}
      value={variant}
      {...named}
    />
  );
}

export function LightPicker(named: PreferenceControlProps) {
  const [variant, pick] = usePreference(Light);
  return (
    <PreferenceChoice
      onPick={pick}
      options={LIGHT_OPTIONS}
      value={variant}
      {...named}
    />
  );
}
