import { checkValue } from "@earendil-works/pi-roam/v1";
import type { ItemCall } from "@earendil-works/pi-roam/v1/web/transcript";
import { DesignDetails, type Revision } from "../../contract.ts";
import { type RevisionTarget, revisionTarget } from "../pane-route.ts";

type CardState =
  | { kind: "ready"; target: RevisionTarget; title: string }
  | {
      kind:
        | "working"
        | "notPublished"
        | "unavailable"
        | "failed"
        | "interrupted"
        | "cancelled";
    };

function isDesignDetails(details: unknown): details is DesignDetails {
  return checkValue(DesignDetails, details) === undefined;
}

export function publishedTarget(
  target: RevisionTarget,
  revisions: readonly Revision[] | undefined,
) {
  const latest = revisions?.findLast(
    ({ artifact }) => artifact === target.artifact,
  );
  return latest?.task === target.task ? target.artifact : target;
}

export function designCardState({
  status,
  details,
}: Pick<ItemCall, "status" | "details">): CardState {
  switch (status) {
    case "pending":
    case "running":
    case "parked":
      return { kind: "working" };
    case "error":
      return { kind: "failed" };
    case "interrupted":
    case "cancelled":
      return { kind: status };
    case "done": {
      if (!isDesignDetails(details)) return { kind: "unavailable" };
      if (!details.publication) return { kind: "notPublished" };
      const { title } = details.publication;
      const target = revisionTarget(details.publication);
      return target && title.trim()
        ? { kind: "ready", target, title }
        : { kind: "unavailable" };
    }
  }
}
