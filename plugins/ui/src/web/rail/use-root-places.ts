import type { RailModel } from "@earendil-works/pi-roam/v1/web/coding";
import { splitProjects } from "./root-places.ts";

export function useRootPlaces(model: RailModel) {
  const answer = model.source.useLevel(model.root, model.rootPath);
  if (answer.kind !== "ready") return answer;
  return {
    kind: "ready",
    loaded: answer.value.children !== undefined,
    ...splitProjects(model.level(answer.value).places),
  } as const;
}
