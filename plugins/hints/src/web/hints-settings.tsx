import { Button } from "@earendil-works/elanor-react";
import type { ThingId } from "@earendil-works/pi-roam/v1";
import {
  ErrorLine,
  InputRow,
  type MakeProps,
  RowList,
  RowNote,
  type ThingSettingsProps,
  useAction,
  useMakeState,
  useMessages,
  useOverriddenStart,
  ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import {
  COMPLETION_FILE_READ,
  DEFAULT_COMPLETION_FILE,
  HintsKind,
} from "../contract.ts";
import { messages } from "../messages.ts";

type HintsInput = { readonly "completion-file"?: string };

type SettingsProps = ThingSettingsProps<
  typeof HintsKind,
  typeof COMPLETION_FILE_READ
>;
export function HintsSettings({ held, readOnly }: SettingsProps) {
  const { t } = useMessages(messages);
  const action = useAction(held);
  const [draft, setDraft] = useState<string | undefined>(undefined);
  const [saved, setSaved] = useState(false);
  const edit = readOnly ? undefined : held.can.edit;
  const stored = held.data["completion-file"];
  const value = draft ?? stored;
  const changed = draft !== undefined && draft.trim() !== stored;
  const save = async () => {
    if (edit === undefined || !changed || action.pending) return;
    const result = await action.run((ctx) =>
      edit.set({ "completion-file": value.trim() }, ctx),
    );
    if (result.kind !== "done") return;
    setDraft(undefined);
    setSaved(true);
  };
  return (
    <>
      <RowNote>{t("settingsNote")}</RowNote>
      <RowList>
        {edit === undefined ? (
          <ValueRow
            label={t("completionFile")}
            description={t("defaultFile", DEFAULT_COMPLETION_FILE)}
            value={
              stored === "" ? t("defaultFile", DEFAULT_COMPLETION_FILE) : stored
            }
          />
        ) : (
          <InputRow
            label={t("completionFile")}
            description={t("completionFileLine", DEFAULT_COMPLETION_FILE)}
            value={value}
            onChange={(next) => {
              setDraft(next);
              setSaved(false);
            }}
            onSubmit={() => void save()}
          />
        )}
      </RowList>
      <ErrorLine text={action.error} />
      {changed ? (
        <div>
          <Button pending={action.pending} onClick={() => void save()}>
            {t("save")}
          </Button>
        </div>
      ) : null}
      {saved ? <RowNote>{t("saved")}</RowNote> : null}
    </>
  );
}
export function HintsMake({ overrides, ...props }: MakeProps<HintsInput>) {
  return overrides === undefined ? (
    <MakeForm {...props} start="" />
  ) : (
    <FromThing {...props} thing={overrides} />
  );
}

function FromThing({
  thing,
  ...props
}: MakeProps<HintsInput> & { readonly thing: ThingId }) {
  const { start } = useOverriddenStart(
    HintsKind,
    props.workspace,
    thing,
    COMPLETION_FILE_READ,
    (data) => data["completion-file"],
    "",
  );
  return start === undefined ? null : <MakeForm {...props} start={start} />;
}

function MakeForm({
  onState,
  prefill,
  start,
}: MakeProps<HintsInput> & { readonly start: string }) {
  const { t } = useMessages(messages);
  const [value, setValue] = useState(
    () => prefill?.["completion-file"] ?? start,
  );
  useMakeState(onState, () => {
    const trimmed = value.trim();
    return {
      kind: "ready",
      input: trimmed === "" ? {} : { "completion-file": trimmed },
    };
  }, [value]);
  return (
    <RowList>
      <InputRow
        label={t("completionFile")}
        description={t("completionFileLine", DEFAULT_COMPLETION_FILE)}
        value={value}
        onChange={setValue}
      />
    </RowList>
  );
}
