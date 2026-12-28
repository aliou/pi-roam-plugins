import { Button } from "@earendil-works/elanor-react";
import {
  ConfirmPopover,
  ErrorLine,
  useHeld,
  useMessages,
  ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { MyLink, ROUTE } from "../../contract.ts";
import { messages } from "../../messages.ts";
import { TailscaleIcon } from "../components/tailscale-icon.tsx";

const LINK = ["link"] as const;

export function AccountRow() {
  const { t } = useMessages(messages);
  const hold = useHeld(MyLink, {}, LINK);
  if (hold.kind === "failed") return <ErrorLine text={hold.error} />;
  if (hold.kind !== "ready") return null;
  const { link } = hold.held.data;
  const { unlink } = hold.held.plain;
  switch (link.kind) {
    case "not-configured":
      return null;
    case "none":
      return (
        <ValueRow
          Icon={TailscaleIcon}
          label={t("provider")}
          description={t("linkHelp")}
          control={
            <Button
              hierarchy="secondary"
              onClick={() => window.location.assign(`${ROUTE}link`)}
            >
              {t("link")}
            </Button>
          }
        />
      );
    case "linked":
      return (
        <ValueRow
          Icon={TailscaleIcon}
          label={t("provider")}
          description={link.account}
          control={
            <ConfirmPopover
              trigger={<Button hierarchy="tertiary">{t("unlink")}</Button>}
              title={t("unlinkTitle")}
              text={t("unlinkText")}
              act={t("unlink")}
              onConfirm={async (ctx) => {
                await unlink(ctx);
              }}
            />
          }
        />
      );
  }
}
