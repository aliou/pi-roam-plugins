import { Button, CopyButton } from "@earendil-works/elanor-react";
import {
  ErrorLine,
  InputRow,
  RowList,
  RowNote,
  useMessages,
  ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { ROUTE } from "../../contract.ts";
import { messages } from "../../messages.ts";
import styles from "./settings.module.css";
import { type SettingsProps, useSettingsForm } from "./use-settings-form.ts";

export function Settings(props: SettingsProps) {
  const { t } = useMessages(messages);
  const {
    values: { issuer, clientId, clientSecret },
    editable,
    hasSecret,
    changed,
    complete,
    saved,
    pending,
    error,
    change,
    save,
    discard,
  } = useSettingsForm(props);
  const redirectUri = `${window.location.origin}${ROUTE}callback`;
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
        {!editable ? (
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
              onSubmit={save}
            />
            <InputRow
              label={t("clientId")}
              value={clientId}
              onChange={(value) => change({ clientId: value })}
              onSubmit={save}
            />
            <InputRow
              secret
              label={t("clientSecret")}
              placeholder={hasSecret ? t("secretKept") : undefined}
              value={clientSecret}
              onChange={(value) => change({ clientSecret: value })}
              onSubmit={save}
            />
          </>
        )}
      </RowList>
      <ErrorLine text={error} />
      {changed ? (
        <div className={styles.actions}>
          <Button disabled={!complete} pending={pending} onClick={save}>
            {t("save")}
          </Button>
          <Button hierarchy="tertiary" disabled={pending} onClick={discard}>
            {t("discard")}
          </Button>
        </div>
      ) : null}
      {saved ? <RowNote>{t("saved")}</RowNote> : null}
    </div>
  );
}
