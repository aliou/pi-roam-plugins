import { type Command, useCommand } from "@earendil-works/pi-roam/v1/web";
import { isTextField } from "@earendil-works/pi-roam/v1/web/kit";
import { messages } from "@earendil-works/pi-roam/v1/web/layout";
import { useEffect, useState } from "react";

const SelectAll: Command = {
  id: "pi.layout.select-all",
  title: messages.message("selectAll"),
};
const REGION = "[data-selectable]";

export function SelectAllCommand({ pane }: { readonly pane: HTMLElement }) {
  const [selectable, setSelectable] = useState(false);
  const [inField, setInField] = useState(() =>
    isTextField(document.activeElement),
  );
  useEffect(() => {
    const check = () => setSelectable(pane.querySelector(REGION) !== null);
    check();
    const observer = new MutationObserver(check);
    observer.observe(pane, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-selectable"],
    });
    return () => observer.disconnect();
  }, [pane]);
  useEffect(() => {
    const moved = () => setInField(isTextField(document.activeElement));
    document.addEventListener("focusin", moved);
    document.addEventListener("focusout", moved);
    moved();
    return () => {
      document.removeEventListener("focusin", moved);
      document.removeEventListener("focusout", moved);
    };
  }, []);
  useCommand(
    SelectAll,
    selectable && !inField
      ? () => {
          const region =
            document.activeElement?.closest(REGION) ??
            pane.querySelector(REGION);
          if (region !== null && region !== undefined)
            getSelection()?.selectAllChildren(region);
        }
      : undefined,
  );
  return null;
}
