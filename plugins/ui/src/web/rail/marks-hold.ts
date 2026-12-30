import type { MyMarks } from "@earendil-works/pi-roam/v1";
import type { Held } from "@earendil-works/pi-roam/v1/web";

export type Marks = Held<typeof MyMarks>["plain"] | undefined;

let marks: Marks;

export function publishMarks(next: Marks): void {
  marks = next;
}

export function takeMarks(): Marks {
  return marks;
}
