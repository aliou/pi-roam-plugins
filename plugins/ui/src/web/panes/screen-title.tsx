import { useNarrowViewport } from "@earendil-works/pi-roam/v1/web";
import type { CodingScreenTitleProps } from "@earendil-works/pi-roam/v1/web/coding";

export function ScreenTitle({ shows, BuiltIn }: CodingScreenTitleProps) {
  const narrow = useNarrowViewport();
  return shows.kind === "session" && !narrow ? null : <BuiltIn shows={shows} />;
}
