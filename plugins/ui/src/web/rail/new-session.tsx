import { Button } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
  EditSquareIcon,
  MakeElsewhere,
  useMessages,
  useRegistry,
} from "@earendil-works/pi-roam/v1/web";
import { messages } from "../../messages.ts";

export function NewSession({ root }: { readonly root: WorkspaceId }) {
  const { t } = useMessages(messages);
  const start = useRegistry(MakeElsewhere)?.get(SessionWorkspace.name);
  if (start === undefined) return null;
  return (
    <Button
      data-ad-new-session=""
      hierarchy="tertiary"
      iconStart={<EditSquareIcon />}
      onClick={() => start.open(root)}
    >
      {t("newSession")}
    </Button>
  );
}
