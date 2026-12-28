import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { RegistryTable } from "@earendil-works/pi-roam/v1";
import type { LayoutPart } from "../src/contract.web.ts";
import { composeParts } from "../src/web/parts/layout-parts.ts";

const card = (part: string, order: number): LayoutPart => ({
  slot: "above-composer",
  part,
  order,
  component: () => null,
});

type Contribution = {
  readonly plugin: string;
  readonly value: readonly LayoutPart[];
};

function compose(...contributions: readonly Contribution[]) {
  const reports: string[] = [];
  const table: unknown = contributions;
  const parts = composeParts(table as RegistryTable<readonly LayoutPart[]>, {
    report: ({ message }) => reports.push(message),
  });
  return { names: parts.map(({ part }) => part), reports };
}

describe("the parts other plugins add", () => {
  it("sorts by order across plugins", () => {
    const { names } = compose(
      { plugin: "acme.recap", value: [card("acme.recap.card", 90)] },
      { plugin: "acme.approvals", value: [card("acme.approvals.ask", 10)] },
    );
    assert.deepEqual(names, ["acme.approvals.ask", "acme.recap.card"]);
  });

  it("keeps the first of two parts with one name and reports the second", () => {
    const { names, reports } = compose(
      { plugin: "acme.one", value: [card("acme.card", 1)] },
      { plugin: "acme.two", value: [card("acme.card", 2)] },
    );
    assert.deepEqual(names, ["acme.card"]);
    assert.deepEqual(reports, ['"acme.card" is contributed twice']);
  });
});
