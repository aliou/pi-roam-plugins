import assert from "node:assert/strict";
import { test } from "node:test";
import { route } from "../src/web/pane-route.ts";

const artifact = "d18bbce8-a181-4d54-ae06-9da297ba1028";

test("an existing artifact link still opens the design without a task", () => {
  assert.deepEqual(route.parse([artifact]), { value: artifact, inner: [] });
  assert.deepEqual(route.format(artifact), [artifact]);
});

test("a published revision has its own reloadable route", () => {
  const target = { artifact, task: "apply:abcd" };
  const segments = [artifact, "revision", "apply:abcd"];
  assert.deepEqual(route.format(target), segments);
  assert.deepEqual(route.parse(segments), { value: target, inner: [] });
});

test("an incomplete revision link cannot open Latest", () => {
  assert.equal(route.parse([artifact, "revision"]), undefined);
});
