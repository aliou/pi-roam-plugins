import { plugin, type RouteShape } from "@earendil-works/pi-roam/v1/web";
import { studioPlugin } from "../../plugin.ts";
import type { Revision } from "../contract.ts";

export type RevisionTarget = Pick<Revision, "artifact" | "task">;
export type PaneTarget = string | RevisionTarget | undefined;

export const Pane = plugin(studioPlugin.name).sidePart<PaneTarget>("pane");

function isArtifact(artifact: string) {
  return /^[a-f0-9-]{36}$/.test(artifact);
}

export function revisionTarget({ artifact, task }: RevisionTarget) {
  if (isArtifact(artifact) && task && task !== "." && task !== "..") {
    return { artifact, task };
  }
}

export const route: RouteShape<PaneTarget> = {
  parse: ([artifact, ...tail]) => {
    if (artifact === undefined) return { value: undefined, inner: [] };
    if (!isArtifact(artifact)) return;
    const [marker, task, ...inner] = tail;
    if (marker !== "revision") return { value: artifact, inner: tail };
    const value = task && revisionTarget({ artifact, task });
    if (value) return { value, inner };
  },
  format: (value) =>
    typeof value === "string"
      ? [value]
      : value
        ? [value.artifact, "revision", value.task]
        : [],
};
