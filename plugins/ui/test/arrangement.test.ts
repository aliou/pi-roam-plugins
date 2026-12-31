import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  activatePane,
  openPane,
  type PaneId,
  paneTree,
} from "@earendil-works/pi-roam/v1/web/layout";
import { arrange } from "../src/web/panes/arrangement.ts";

const id = (name: string) => name as PaneId;
const chat = { pane: id("chat"), closable: false };
const files = { pane: id("files"), closable: true };
const steps = { pane: id("steps"), closable: true };
const panes = [chat, files, steps];
const beside = openPane(
  openPane(paneTree([chat.pane]), files.pane, chat.pane),
  steps.pane,
  files.pane,
);

describe("one main pane with the views at its side", () => {
  it("lists side views in their visible tree order", () => {
    const arrangement = arrange(
      [chat, steps, files],
      beside,
      chat.pane,
      undefined,
    );
    assert.deepEqual(arrangement?.views, [steps, files]);
  });

  it("keeps the chat as the main pane when a view shares its group", () => {
    const shared = paneTree([chat.pane, files.pane]);
    const arrangement = arrange([chat, files], shared, files.pane, undefined);
    assert.equal(arrangement?.main, chat);
    assert.deepEqual(arrangement?.views, [files]);
    assert.equal(arrangement?.shown, files);
  });

  it("shows a view activated by the add menu before the route catches up", () => {
    const shared = paneTree([chat.pane, files.pane, steps.pane]);
    const activated = activatePane(shared, steps.pane);
    const arrangement = arrange(panes, activated, files.pane, files.pane);
    assert.equal(arrangement?.shown, steps);
  });

  it("shows the focused view", () => {
    assert.equal(arrange(panes, beside, files.pane, steps.pane)?.shown, files);
  });

  it("keeps the last view while the chat has the focus", () => {
    assert.equal(arrange(panes, beside, chat.pane, files.pane)?.shown, files);
  });

  it("falls back to another view once the last one closed", () => {
    assert.equal(
      arrange([chat, steps], beside, chat.pane, files.pane)?.shown,
      steps,
    );
  });

  it("shows no view when only the chat is open", () => {
    const arrangement = arrange(
      [chat],
      paneTree([chat.pane]),
      chat.pane,
      undefined,
    );
    assert.equal(arrangement?.shown, undefined);
  });
});
