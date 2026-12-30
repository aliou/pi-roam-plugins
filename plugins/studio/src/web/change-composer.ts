import type { SessionId } from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { usePaneShown } from "@earendil-works/pi-roam/v1/web/layout";
import {
  type ComposerButtonProps,
  useSessionSide,
} from "@earendil-works/pi-roam/v1/web/transcript";
import { useLayoutEffect, useSyncExternalStore } from "react";

type Writer = Pick<ComposerButtonProps, "insert" | "focus">;
const writers = new Map<string, Set<Writer>>();
const listeners = new Set<() => void>();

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

export function ChangeComposer({ where, insert, focus }: ComposerButtonProps) {
  const { session, conversation } = where;
  const area = useSessionSide()?.area;
  const visible = usePaneShown();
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
    const writer = { insert, focus };
    group.add(writer);
    writers.set(key, group);
    changed();
    return () => {
      group.delete(writer);
      if (!group.size) writers.delete(key);
      changed();
    };
  }, [area, session, conversation, visible, insert, focus]);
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
