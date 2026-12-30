import { IconButton } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import {
  AddIcon,
  AddThing,
  useMessages,
  useSheet,
} from "@earendil-works/pi-roam/v1/web";
import { messages } from "../../messages.ts";

const SHEET = "new-project";
const START = { kind: Project.name };

export function NewProject({ root }: { readonly root: WorkspaceId }) {
  const { t } = useMessages(messages);
  const sheet = useSheet();
  return (
    <>
      <IconButton
        aria-label={t("newProject")}
        data-ad-new-project=""
        density="compact"
        hierarchy="tertiary"
        onClick={() => sheet.open(SHEET)}
      >
        <AddIcon />
      </IconButton>
      {sheet.isOpen(SHEET) ? (
        <AddThing
          onAdded={sheet.close}
          onClose={sheet.close}
          opens
          start={START}
          workspace={root}
        />
      ) : null}
    </>
  );
}
