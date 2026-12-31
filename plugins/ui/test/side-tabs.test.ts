import assert from "node:assert/strict";
import { it } from "node:test";
import type { Pane, PaneId } from "@earendil-works/pi-roam/v1/web/layout";
import { sideTabModels } from "../src/web/panes/side-tab-models.ts";

const id = (name: string) => name as PaneId;
const Icon = () => null;
const files: Pane = {
  pane: id("files"),
  title: "Files",
  icon: Icon,
  closable: true,
  unseen: true,
  content: null,
};
const steps: Pane = {
  pane: id("steps"),
  title: "Steps",
  closable: false,
  content: null,
};

it("gives the built-in band each side view's tab state", () => {
  assert.deepEqual(
    sideTabModels([files, steps], files, new Set([steps.pane])),
    [
      {
        pane: files.pane,
        title: "Files",
        icon: Icon,
        unseen: true,
        closable: true,
        pending: false,
        active: true,
        mark: { "data-pane-tab": files.pane },
      },
      {
        pane: steps.pane,
        title: "Steps",
        icon: undefined,
        unseen: false,
        closable: false,
        pending: true,
        active: false,
        mark: { "data-pane-tab": steps.pane },
      },
    ],
  );
});
