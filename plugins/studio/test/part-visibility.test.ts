import assert from "node:assert/strict";
import { it } from "node:test";
import { createPartVisibility } from "../src/web/viewer/part-visibility.ts";

it("keeps manual hides independent of temporary isolation", () => {
  const parts = createPartVisibility();
  parts.toggle("hidden", true);
  parts.isolate("first", true);

  assert.deepEqual(parts.state("other", true), {
    allowed: false,
    visible: false,
    isolated: false,
  });
  parts.toggle("other", true);
  assert.equal(parts.isolation, "first");
  parts.toggle("first", true);
  assert.deepEqual(parts.state("first", true), {
    allowed: true,
    visible: false,
    isolated: true,
  });
  parts.toggle("first", true);
  assert.equal(parts.state("first", true).visible, true);

  parts.exitIsolation();
  assert.equal(parts.state("other", true).visible, true);
  assert.equal(parts.state("hidden", true).visible, false);
  parts.showAll();
  assert.equal(parts.state("hidden", true).visible, true);
});

it("does not persist exclusions from layers as manual hides", () => {
  const parts = createPartVisibility();
  parts.toggle("outside-layer", false);
  assert.equal(parts.state("outside-layer", false).visible, false);
  assert.equal(parts.state("outside-layer", true).visible, true);
});
