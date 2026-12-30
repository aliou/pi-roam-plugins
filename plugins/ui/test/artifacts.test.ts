import assert from "node:assert/strict";
import { it } from "node:test";
import { artifactsOf } from "../src/web/side-items/artifacts.ts";

it("lists documents, boards and widgets by name, and leaves out other things", () => {
  const plan = { kind: "pi.markdown-documents.document", name: "Plan" };
  const board = { kind: "pi.canvas.board", name: "Flow" };
  const widget = { kind: "pi.html-widgets.widget", name: "Chart" };
  const server = { kind: "pi.mcp.server", name: "Aperture" };
  assert.deepEqual(artifactsOf([plan, server, board, widget]), [
    widget,
    board,
    plan,
  ]);
});
