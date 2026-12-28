import { useSessionTabs } from "@earendil-works/pi-roam/v1/web/coding";
import type { ReactNode } from "react";
import { SideItem } from "../../../contract.web.ts";

export function ViewItem({
  part,
  detail,
}: {
  readonly part: string;
  readonly detail?: ReactNode;
}) {
  const tabs = useSessionTabs();
  const entry = tabs?.entries.find((each) => each.part === part);
  if (tabs === undefined || entry === undefined) return null;
  return (
    <SideItem
      detail={detail}
      icon={entry.icon}
      onOpen={() => tabs.open({ kind: "part", part })}
      title={entry.title}
    />
  );
}
