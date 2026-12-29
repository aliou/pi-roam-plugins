export const sceneLabelLimit = 120;

export function validSceneLabel(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= sceneLabelLimit &&
    value.trim().length > 0
  );
}
