import { Button, SideNavigation } from "@earendil-works/elanor-react";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import {
  ErrorLine,
  useAction,
  useMessages,
} from "@earendil-works/pi-roam/v1/web";
import type { RailModel } from "@earendil-works/pi-roam/v1/web/coding";
import { messages } from "../../messages.ts";
import { PlaceTree } from "./place-tree.tsx";
import styles from "./rail.module.css";
import { SessionItem } from "./session-item.tsx";
import type { usePinned } from "./use-pinned.ts";

export function PinnedList({
  model,
  pinned,
}: {
  readonly model: RailModel;
  readonly pinned: ReturnType<typeof usePinned>;
}) {
  const { t } = useMessages(messages);
  const { run, pending, error } = useAction();
  if (pinned.kind === "failed") return <ErrorLine text={pinned.error} />;
  if (pinned.kind !== "ready") return null;
  const { rows, moreAfter, more } = pinned;
  return (
    <>
      <SideNavigation.Root>
        <SideNavigation.List>
          {rows.map((row) =>
            row.kind === "workspace" && row.workspaceKind === Project.name ? (
              <PlaceTree key={row.workspace} model={model} rows={[row]} />
            ) : (
              <SessionItem key={row.workspace} model={model} row={row} />
            ),
          )}
        </SideNavigation.List>
      </SideNavigation.Root>
      {moreAfter && more !== undefined ? (
        <Button
          className={styles.more}
          hierarchy="tertiary"
          onClick={() => void run(more)}
          pending={pending}
        >
          {t("more")}
        </Button>
      ) : null}
      <ErrorLine text={error} />
    </>
  );
}
