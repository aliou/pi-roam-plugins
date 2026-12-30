import { nul, type SessionId, str, union } from "@earendil-works/pi-roam/v1";
import {
  plugin,
  type SlotHandle,
  slotOf,
  useHost,
  usePageSlot,
} from "@earendil-works/pi-roam/v1/web";
import { useSessionTabs } from "@earendil-works/pi-roam/v1/web/coding";
import { useSessionSide } from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect } from "react";
import { studioPlugin } from "../../plugin.ts";
import {
  Pane,
  type PaneTarget,
  type RevisionTarget,
  route,
} from "./pane-route.ts";

const Selection = plugin(studioPlugin.name).pageSlot<string | null>(
  "selection",
  {
    initial: null,
    stored: { version: 1, schema: union([str(), nul()]) },
  },
);

const openings = new EventTarget();
const restoring = new Map<string, Map<string, string>>();
const studioPane = `side:${Pane.part}`;

function selectionKey(session: SessionId, artifact: string) {
  return JSON.stringify([session, artifact]);
}

function openingKey(area: string, artifact: string) {
  return JSON.stringify([area, artifact]);
}

export function useDesignSelection(session: SessionId, artifact: string) {
  return usePageSlot(Selection, selectionKey(session, artifact));
}

export function useOpenDesign(session: SessionId) {
  const side = useSessionSide();
  const host = useHost();
  if (!side) return;
  return (target: Exclude<PaneTarget, undefined>) => {
    const artifact = typeof target === "string" ? target : target.artifact;
    const task = typeof target === "string" ? "" : target.task;
    openings.dispatchEvent(new Event(openingKey(side.area, artifact)));
    slotOf(host, Selection, selectionKey(session, artifact)).set(task);
    side.open(Pane, artifact);
  };
}

export function onDesignOpen(
  area: string,
  artifact: string,
  handler: () => void,
) {
  const key = openingKey(area, artifact);
  openings.addEventListener(key, handler);
  return () => openings.removeEventListener(key, handler);
}

export function revisionPane(target: RevisionTarget) {
  return `${studioPane}/${route.format(target).map(encodeURIComponent).join("/")}`;
}

function restoreSelection(selection: SlotHandle<string | null>, task: string) {
  const restore = () => {
    if (selection.read() === null) selection.set(task);
  };
  if (selection.ready()) {
    restore();
  } else {
    const stop = selection.subscribe(() => {
      if (!selection.ready()) return;
      stop();
      restore();
    });
  }
}

export function useRestoreDesignTabs(session: SessionId, value: PaneTarget) {
  const host = useHost();
  const tabs = useSessionTabs();
  const side = useSessionSide();
  const artifact = typeof value === "string" ? value : value?.artifact;
  const task = typeof value === "string" ? "" : (value?.task ?? "");
  useEffect(() => {
    if (!tabs || !side) return;
    const legacy = tabs.views.filter(({ pane }) => {
      const [part, , marker] = pane.split("/");
      return (
        pane === studioPane || (part === studioPane && marker === "revision")
      );
    });
    if (legacy.length === 0) return;
    let designs = restoring.get(side.area);
    if (!designs) {
      designs = new Map();
      restoring.set(side.area, designs);
      const batch = designs;
      queueMicrotask(() => {
        restoring.delete(side.area);
        const existing = new Set<string>(tabs.views.map(({ pane }) => pane));
        for (const [artifact, task] of batch) {
          if (existing.has(`${studioPane}/${artifact}`)) continue;
          if (task)
            restoreSelection(
              slotOf(host, Selection, selectionKey(session, artifact)),
              task,
            );
          side.open(Pane, artifact, { focus: false });
        }
        const obsolete = legacy
          .filter(({ shown }) => !shown)
          .map(({ pane }) => pane);
        if (obsolete.length > 0) tabs.close(obsolete);
      });
    }
    if (artifact && (!task || !designs.has(artifact)))
      designs.set(artifact, task);
  }, [artifact, task, tabs, side, host, session]);
}
