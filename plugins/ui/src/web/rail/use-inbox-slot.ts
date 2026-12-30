import { useSyncExternalStore } from "react";

let element: HTMLElement | null = null;
const listeners = new Set<() => void>();

export function setInboxElement(next: HTMLElement | null): void {
  if (next === element) return;
  element = next;
  for (const changed of listeners) changed();
}

export function useInboxElement(): HTMLElement | null {
  return useSyncExternalStore(subscribe, read);
}

const read = (): HTMLElement | null => element;

function subscribe(changed: () => void): () => void {
  listeners.add(changed);
  return () => {
    listeners.delete(changed);
  };
}
