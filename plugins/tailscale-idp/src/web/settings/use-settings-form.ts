import {
  type ThingSettingsProps,
  useAction,
} from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import type { SettingsKind } from "../../contract.ts";

export const SETTINGS_READ = ["issuer", "clientId", "hasSecret"] as const;

export type SettingsProps = ThingSettingsProps<
  typeof SettingsKind,
  typeof SETTINGS_READ
>;

type Draft = {
  readonly issuer?: string;
  readonly clientId?: string;
  readonly clientSecret?: string;
};

export function useSettingsForm({ held, readOnly }: SettingsProps) {
  const action = useAction(held);
  const [draft, setDraft] = useState<Draft>({});
  const [saved, setSaved] = useState(false);
  const edit = readOnly ? undefined : held.can.edit;
  const { hasSecret } = held.data;
  const issuer = draft.issuer ?? held.data.issuer;
  const clientId = draft.clientId ?? held.data.clientId;
  const clientSecret = draft.clientSecret ?? "";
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
  return {
    values: { issuer, clientId, clientSecret },
    editable: edit !== undefined,
    hasSecret,
    changed,
    complete,
    saved,
    pending: action.pending,
    error: action.error,
    change,
    save: () => void save(),
    discard: () => setDraft({}),
  };
}
