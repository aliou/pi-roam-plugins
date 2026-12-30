import { useRoute } from "@earendil-works/pi-roam/v1/web/kit";
import { useLayoutEffect } from "react";
import { usePageName } from "./use-page-name.ts";

export function PageTitleHold() {
  const name = usePageName(useRoute());
  useLayoutEffect(() => {
    const initial = document.title;
    document.title = [name, location.hostname].filter(Boolean).join(" · ");
    return () => {
      document.title = initial;
    };
  }, [name]);
  return null;
}
