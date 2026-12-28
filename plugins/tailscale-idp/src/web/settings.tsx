import { Button, CopyButton } from "@earendil-works/elanor-react";
import {
  ErrorLine,
  InputRow,
  RowList,
  RowNote,
  type ThingSettingsProps,
  useAction,
  useMessages,
  ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { ROUTE, type SettingsKind } from "../contract.ts";
import { messages } from "../messages.ts";
import styles from "./settings.module.css";

export const SETTINGS_READ = ["issuer", "clientId", "hasSecret"] as const;

type Draft = {
  readonly issuer?: string;
  readonly clientId?: string;
  readonly clientSecret?: string;
};

export function Settings({
  held,
  readOnly,
}: ThingSettingsProps<typeof SettingsKind, typeof SETTINGS_READ>) {
  const { t } = useMessages(messages);
  const action = useAction(held);
  const [draft, setDraft] = useState<Draft>({});
  const [saved, setSaved] = useState(false);
  const edit = readOnly ? undefined : held.can.edit;
  const { hasSecret } = held.data;
  const issuer = draft.issuer ?? held.data.issuer;
  const clientId = draft.clientId ?? held.data.clientId;
  const clientSecret = draft.clientSecret ?? "";
  const redirectUri = `${window.location.origin}${ROUTE}callback`;
  const changed =
    issuer !== held.data.issuer ||
    clientId !== held.data.clientId ||
    clientSecret !== "";
  const complete =
    issuer.trim() !== "" &&
    clientId.trim() !== "" &&
    (hasSecret || clientSecret !== "");
  const change = (part: Draft) => {
    setDraft({ ...draft, ...part });
    setSaved(false);
  };
  const save = async () => {
    if (edit === undefined || !changed || !complete || action.pending) return;
    const secret = clientSecret === "" ? {} : { clientSecret };
    const result = await action.run((ctx) =>
      edit.configure(
        { issuer: issuer.trim(), clientId: clientId.trim(), ...secret },
        ctx,
      ),
    );
    if (result.kind !== "done") return;
    setDraft({});
    setSaved(true);
  };
  const submit = () => void save();
  return (
    <div className={styles.part}>
      <RowNote>{t("settingsHelp")}</RowNote>
      <RowList>
        <ValueRow
          label={t("redirectUri")}
          description={<span className={styles.address}>{redirectUri}</span>}
          control={
            <CopyButton value={redirectUri} aria-label={t("copyRedirectUri")} />
          }
        />
        {edit === undefined ? (
          <>
            <ValueRow label={t("issuer")} value={issuer} />
            <ValueRow label={t("clientId")} value={clientId} />
          </>
        ) : (
          <>
            <InputRow
              label={t("issuer")}
              placeholder="https://idp.ts.pango-lin.net"
              value={issuer}
              onChange={(value) => change({ issuer: value })}
              onSubmit={submit}
            />
            <InputRow
              label={t("clientId")}
              value={clientId}
              onChange={(value) => change({ clientId: value })}
              onSubmit={submit}
            />
            <InputRow
              secret
              label={t("clientSecret")}
              placeholder={hasSecret ? t("secretKept") : undefined}
              value={clientSecret}
              onChange={(value) => change({ clientSecret: value })}
              onSubmit={submit}
            />
          </>
        )}
      </RowList>
      <ErrorLine text={action.error} />
      {changed ? (
        <div className={styles.actions}>
          <Button
            disabled={!complete}
            pending={action.pending}
            onClick={submit}
          >
            {t("save")}
          </Button>
          <Button
            hierarchy="tertiary"
            disabled={action.pending}
            onClick={() => setDraft({})}
          >
            {t("discard")}
          </Button>
        </div>
      ) : null}
      {saved ? <RowNote>{t("saved")}</RowNote> : null}
    </div>
  );
}
