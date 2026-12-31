import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  applyPaneEdit,
  groupsOf,
  type Pane,
  type PaneId,
  paneTree,
} from "@earendil-works/pi-roam/v1/web/layout";
import { sideMove } from "../src/web/panes/use-side-drag.ts";

const id = (name: string) => name as PaneId;
const view = (name: string): Pane => ({
  pane: id(name),
  title: name,
  closable: true,
  content: null,
});
const files = view("files");
const steps = view("steps");
const notes = view("notes");
const views = [files, steps, notes];
const tree = paneTree([id("chat"), files.pane, steps.pane, notes.pane]);
const group = groupsOf(tree)[0]?.paneGroup;
assert.ok(group);

describe("flat side-tab reordering", () => {
  it("moves a view before another view", () => {
    assert.deepEqual(
      sideMove(tree, views, steps.pane, {
        over: files.pane,
        after: false,
      }),
      {
        kind: "move",
        pane: steps.pane,
        paneGroup: group,
        before: files.pane,
      },
    );
  });

  it("moves a view after another view", () => {
    const edit = sideMove(tree, views, files.pane, {
      over: steps.pane,
      after: true,
    });
    assert.deepEqual(edit, {
      kind: "move",
      pane: files.pane,
      paneGroup: group,
      before: notes.pane,
    });
    assert.ok(edit);
    assert.deepEqual(groupsOf(applyPaneEdit(tree, edit))[0]?.tabs, [
      id("chat"),
      steps.pane,
      files.pane,
      notes.pane,
    ]);
  });

  it("moves a view into the next visible position", () => {
    const edit = sideMove(tree, views, notes.pane, {
      over: files.pane,
      after: true,
    });
    assert.deepEqual(edit, {
      kind: "move",
      pane: notes.pane,
      paneGroup: group,
      before: steps.pane,
    });
  });

  it("does nothing when the view already occupies the drop position", () => {
    assert.equal(
      sideMove(tree, views, files.pane, {
        over: steps.pane,
        after: false,
      }),
      undefined,
    );
  });
});
