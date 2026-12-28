import type { SessionPlaceProps } from "../../contract.web.ts";
import { useParts } from "../parts/use-parts.ts";

export function SideParts({ session }: SessionPlaceProps) {
  return useParts("side-items").map(({ part, component: Part }) => (
    <Part key={part} session={session} />
  ));
}
