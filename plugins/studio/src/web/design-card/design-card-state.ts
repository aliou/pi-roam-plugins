import { checkValue } from "@earendil-works/pi-roam/v1";
import type { ItemCall } from "@earendil-works/pi-roam/v1/web/transcript";
import { DesignDetails } from "../../contract.ts";

type CardState =
  | { kind: "ready"; artifact: string; title: string }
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
      const { artifact, title } = details.publication;
      return title.trim()
        ? { kind: "ready", artifact, title }
        : { kind: "unavailable" };
    }
  }
}
