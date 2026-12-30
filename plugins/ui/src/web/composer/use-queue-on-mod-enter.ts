import { type Command, useKeyMatch } from "@earendil-works/pi-roam/v1/web";
import { type RefObject, useEffect } from "react";
import { messages } from "../../messages.ts";

const Queue: Command = {
  id: "pi.transcript.queue",
  title: messages.message("queue"),
  keys: [],
};

function isModEnter(event: KeyboardEvent): boolean {
  return (
    event.key === "Enter" &&
    (event.metaKey || event.ctrlKey) &&
    !event.shiftKey &&
    !event.isComposing
  );
}

export function useQueueOnModEnter(
  inField: RefObject<HTMLElement | null>,
): void {
  const isQueue = useKeyMatch(Queue);
  useEffect(() => {
    const field = inField.current?.closest<HTMLElement>(
      "[data-composer-field]",
    );
    if (field === null || field === undefined) return;
    const queue = (event: KeyboardEvent) => {
      if (!isModEnter(event) || !(event.target instanceof HTMLElement)) return;
      const press = new KeyboardEvent("keydown", {
        key: "Enter",
        code: "Enter",
        altKey: true,
        bubbles: true,
        cancelable: true,
      });
      if (isQueue(event) || !isQueue(press)) return;
      event.preventDefault();
      event.stopPropagation();
      event.target.dispatchEvent(press);
    };
    field.addEventListener("keydown", queue, { capture: true });
    return () => field.removeEventListener("keydown", queue, { capture: true });
  }, [inField, isQueue]);
}
