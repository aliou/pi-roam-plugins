import type { ComposerButtonProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { useRef } from "react";
import { useQueueOnModEnter } from "./use-queue-on-mod-enter.ts";

function fieldOf(element: Element | null): Element | null {
  return element?.closest("[data-composer-field]") ?? null;
}

function moveCaretToStart(field: Element | null): void {
  const text = field?.querySelector<HTMLElement>("[data-message]");
  if (text === null || text === undefined) return;
  text.focus();
  getSelection()?.collapse(text, 0);
}

export function useComposerActions(insert: ComposerButtonProps["insert"]) {
  const trigger = useRef<HTMLButtonElement>(null);
  const picked = useRef<string>(undefined);
  useQueueOnModEnter(trigger);
  const attach = () =>
    fieldOf(trigger.current)
      ?.querySelector<HTMLElement>("[data-composer-attach]")
      ?.click();
  const pick = (command: string) => {
    picked.current = command;
  };
  const insertPicked = (open: boolean) => {
    const command = picked.current;
    if (open || command === undefined) return;
    picked.current = undefined;
    moveCaretToStart(fieldOf(trigger.current));
    requestAnimationFrame(() => insert(command));
  };
  return { trigger, attach, pick, insertPicked };
}
