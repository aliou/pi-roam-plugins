import { useKindIcon } from "@earendil-works/pi-roam/v1/web";
import type { SessionTabs } from "@earendil-works/pi-roam/v1/web/coding";
import type { ComponentType } from "react";

export type SessionView = {
  readonly id: string;
  readonly title: string;
  readonly icon: ComponentType;
  readonly onOpen: () => void;
};

export function useSessionViews({ entries, things, open }: SessionTabs): {
  readonly views: readonly SessionView[];
  readonly things: readonly SessionView[];
  readonly failure: string | undefined;
} {
  const kindIcon = useKindIcon();
  return {
    views: entries.map(({ part, title, icon }) => ({
      id: part,
      title,
      icon,
      onOpen: () => open({ kind: "part", part }),
    })),
    things: (things.kind === "ready" ? things.rows : []).map(
      ({ thing, kind, name }) => ({
        id: thing,
        title: name,
        icon: kindIcon(kind),
        onOpen: () => open({ kind: "thing", thing }),
      }),
    ),
    failure: things.kind === "failed" ? things.error : undefined,
  };
}
