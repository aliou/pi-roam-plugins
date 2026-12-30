import { Composer } from "@earendil-works/elanor-react";
import type { SessionId } from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { usePaneShown } from "@earendil-works/pi-roam/v1/web/layout";
import {
  type ComposerButtonProps,
  useSessionSide,
} from "@earendil-works/pi-roam/v1/web/transcript";
import { useLayoutEffect, useSyncExternalStore } from "react";

type Writer = (text: string) => boolean;
const writers = new Map<string, Set<Writer>>();
const listeners = new Set<() => void>();

export function changeName(name: string) {
  return name.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase();
}

function address(
  area: string,
  session: SessionId,
  conversation: ConversationKey,
) {
  return JSON.stringify([area, session, conversation]);
}

function changed() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function ChangeComposer({ where }: ComposerButtonProps) {
  const { session, conversation } = where;
  const area = useSessionSide()?.area;
  const visible = usePaneShown();
  const actions = Composer.useActions();
  useLayoutEffect(() => {
    if (
      !area ||
      session === undefined ||
      conversation === undefined ||
      !visible
    )
      return;
    const key = address(area, session, conversation);
    const group = writers.get(key) ?? new Set<Writer>();
    const writer: Writer = (text) => {
      if (!actions.insert(text, { at: "end", startLine: true })) return false;
      actions.focus({ at: "end" });
      return true;
    };
    group.add(writer);
    writers.set(key, group);
    changed();
    return () => {
      group.delete(writer);
      if (!group.size) writers.delete(key);
      changed();
    };
  }, [actions, area, session, conversation, visible]);
  return null;
}

export function useChangeComposer(
  session: SessionId,
  conversation: ConversationKey,
) {
  const area = useSessionSide()?.area;
  return useSyncExternalStore(subscribe, () => {
    if (!area) return;
    const group = writers.get(address(area, session, conversation));
    if (group?.size !== 1) return;
    return group.values().next().value;
  });
}
