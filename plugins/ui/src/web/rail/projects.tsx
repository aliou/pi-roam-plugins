import { Text } from "@earendil-works/elanor-react";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import type { RailModel } from "@earendil-works/pi-roam/v1/web/coding";
import { messages } from "../../messages.ts";
import { NotReady } from "../components/not-ready.tsx";
import { PlaceTree } from "./place-tree.tsx";
import styles from "./rail.module.css";
import type { useRootPlaces } from "./use-root-places.ts";

export function Projects({
  places,
  model,
}: {
  readonly places: ReturnType<typeof useRootPlaces>;
  readonly model: RailModel;
}) {
  const { t } = useMessages(messages);
  if (places.kind !== "ready") return <NotReady answer={places} />;
  if (places.projects.length === 0 && places.loaded)
    return <Text className={styles.note}>{t("noProjects")}</Text>;
  return <PlaceTree model={model} rows={places.projects} />;
}
