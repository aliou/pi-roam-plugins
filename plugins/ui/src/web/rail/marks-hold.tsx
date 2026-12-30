import { MyMarks } from "@earendil-works/pi-roam/v1";
import { useHeld } from "@earendil-works/pi-roam/v1/web";
import { useEffect } from "react";
import { publishMarks } from "./marks-hold.ts";

export function MarksHold() {
  const marks = useHeld(MyMarks, {}, []);
  const ready = marks.kind === "ready" ? marks.held.plain : undefined;
  useEffect(() => {
    if (ready === undefined) return;
    publishMarks(ready);
    return () => publishMarks(undefined);
  }, [ready]);
  return null;
}
