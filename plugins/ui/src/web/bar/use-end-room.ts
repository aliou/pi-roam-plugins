import { useTitleRow } from "@earendil-works/pi-roam/v1/web/chrome";
import { type RefObject, useLayoutEffect } from "react";
import { endRoom } from "./end-room.ts";

export function useEndRoom(root: RefObject<HTMLElement | null>): void {
  const row = useTitleRow();
  useLayoutEffect(() => {
    const element = root.current;
    if (element === null || row === null) return;
    const place = () => {
      const { right } = element.getBoundingClientRect();
      element.style.setProperty(
        "--end-room",
        `${endRoom(row.free(), right)}px`,
      );
    };
    place();
    return row.watch(place);
  }, [root, row]);
}
