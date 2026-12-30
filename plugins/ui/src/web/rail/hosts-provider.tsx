import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { ReactNode } from "react";
import { HostsContext, useHostsIn } from "./use-hosts.ts";

export function HostsProvider({
  root,
  children,
}: {
  readonly root: WorkspaceId;
  readonly children: ReactNode;
}) {
  return <HostsContext value={useHostsIn(root)}>{children}</HostsContext>;
}
