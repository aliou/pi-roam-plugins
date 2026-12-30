import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  resizeSide,
  sideShare,
  sideSizing,
  toggleSideExpansion,
} from "../src/web/panes/side-sizing.ts";

describe("side pane sizing", () => {
  it("uses wide mode only while the view requests it", () => {
    const regular = sideSizing(undefined, "test-1", false, true);
    const wide = sideSizing(regular, "test-1", true, true);
    assert.equal(sideShare(wide, 46), 72);
    assert.equal(sideShare(sideSizing(wide, "test-1", false, true), 46), 46);
    assert.equal(sideShare(sideSizing(wide, undefined, false, false), 46), 46);
    assert.equal(sideShare(sideSizing(wide, "test-2", false, true), 46), 46);
  });

  it("does not shrink an already wider split", () => {
    assert.equal(
      sideShare(sideSizing(undefined, "test-1", true, true), 75),
      75,
    );
  });

  it("respects a manual width while wide without carrying it to the next view", () => {
    const sized = resizeSide(sideSizing(undefined, "test-1", true, true), 54);
    assert.equal(sideShare(sideSizing(sized, "test-1", true, true), 46), 54);
    assert.equal(sideShare(sideSizing(sized, "test-2", true, true), 46), 72);
    const hidden = sideSizing(sized, undefined, false, false);
    assert.equal(sideShare(hidden, 46), 46);
    assert.equal(sideShare(sideSizing(hidden, "test-1", true, true), 46), 72);
  });

  it("releases manual sizing when hiding an empty sidebar", () => {
    const sized = resizeSide(sideSizing(undefined, undefined, false, true), 54);

    const hidden = sideSizing(sized, undefined, false, false);

    assert.equal(hidden.manual, false);
  });

  it("expands the side and restores the current split without changing its width", () => {
    const sized = resizeSide(sideSizing(undefined, "test-1", true, true), 54);
    const expanded = toggleSideExpansion(sized);
    assert.equal(expanded.expanded, true);
    assert.equal(sideShare(expanded, 46), 54);

    const restored = toggleSideExpansion(expanded);
    assert.equal(restored.expanded, false);
    assert.equal(sideShare(restored, 46), 54);
  });

  it("discards an unfinished drag when expanding the side", () => {
    const split = sideSizing(undefined, "test-1", false, true);
    const expanded = toggleSideExpansion({ ...split, preview: 60 });
    assert.equal(sideShare(expanded, 46), 46);
  });

  it("leaves expansion behind when changing or hiding the view", () => {
    const expanded = toggleSideExpansion(
      sideSizing(undefined, "test-1", true, true),
    );
    assert.equal(sideSizing(expanded, "test-2", true, true).expanded, false);
    assert.equal(sideSizing(expanded, undefined, false, false).expanded, false);
  });
});
