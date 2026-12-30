import { lit, nul, obj, union } from "@earendil-works/pi-roam/v1";
import { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { uiWeb } from "../web-plugin.ts";
import { DEFAULT_CHOICES, type RecentsChoices } from "./recents-choices.ts";

const Schema = obj({
  status: union([
    lit("all"),
    lit("failed"),
    lit("idle"),
    lit("stopped"),
    lit("unread"),
    lit("working"),
  ]),
  activity: union([lit("all"), lit("day1"), lit("day3"), lit("day7")]),
  machine: union([MachineId, nul()]),
  groupBy: union([lit("none"), lit("date"), lit("machine"), lit("state")]),
  sortBy: union([lit("touchedAt"), lit("madeAt"), lit("name")]),
});

const Slot = uiWeb.pageSlot<RecentsChoices>("recents-choices", {
  initial: DEFAULT_CHOICES,
  stored: { version: 1, schema: Schema },
});

export function useRecentsChoices() {
  return usePageSlot(Slot);
}
