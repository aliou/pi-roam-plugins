import type { Static } from "@earendil-works/pi-roam/v1";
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
import type {
  Configure,
  PushSettingsKind,
  SETTINGS_READ,
} from "../contract.ts";
import { messages } from "../messages.ts";

type Props = ThingSettingsProps<typeof PushSettingsKind, typeof SETTINGS_READ>;

export function PushIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      aria-hidden="true"
    >
      <path d="M5 17h14l-2-3V9a5 5 0 0 0-10 0v5l-2 3Zm5 3h4" />
    </svg>
  );
}

export function PushSettings({ held, readOnly }: Props) {
  const { t } = useMessages(messages);
  const action = useAction(held);
  const [team, setTeam] = useState<string>();
  const [id, setId] = useState<string>();
  const [key, setKey] = useState("");
  const [test, setTest] = useState("");
  const edit = readOnly ? undefined : held.can.edit;
  const teamId = team ?? held.data.teamId;
  const keyId = id ?? held.data.keyId;
  if (!edit)
    return (
      <ValueRow label={t("title")} value={held.data.hasKey ? t("set") : ""} />
    );

  const save = async () => {
    const change: Static<typeof Configure> = {
      teamId: teamId.trim(),
      keyId: keyId.trim(),
    };
    if (key) change.key = key.trim();
    const result = await action.run((ctx) => edit.configure(change, ctx));
    if (result.kind === "done") {
      setKey("");
      setTeam(undefined);
      setId(undefined);
    }
  };

  const send = async () => {
    await action.run(async (ctx) => {
      const result = await edit.sendTest({}, ctx);
      setTest(result === "sent" ? t("sent") : t("testFailed"));
    });
  };

  return (
    <div>
      <RowNote>{t("help")}</RowNote>
      <RowList>
        <InputRow label={t("team")} value={teamId} onChange={setTeam} />
        <InputRow label={t("keyId")} value={keyId} onChange={setId} />
        <label>
          {t("key")}
          <textarea
            value={key}
            onChange={(event) => setKey(event.currentTarget.value)}
            spellCheck={false}
            autoComplete="off"
          />
        </label>
      </RowList>
      <button
        type="button"
        disabled={
          action.pending || !teamId || !keyId || (!key && !held.data.hasKey)
        }
        onClick={() => void save()}
      >
        {t("save")}
      </button>
      <button
        type="button"
        disabled={action.pending || !held.data.hasKey}
        onClick={() => void send()}
      >
        {t("test")}
      </button>
      <ErrorLine text={action.error || held.data.lastError} />
      {test && <RowNote>{test}</RowNote>}
    </div>
  );
}
