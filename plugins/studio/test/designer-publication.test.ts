import assert from "node:assert/strict";
import test from "node:test";
import type { Revision } from "../src/contract.ts";
import { publishReserved } from "../src/designer/publication.ts";
import { revision } from "../src/history.ts";

const draft = { title: "Spacer", source: "scene source" };

test("a failed pane open returns the saved artifact and keeps its reservation", async () => {
  const rows: Revision[] = [];
  const task = "task";
  let reservation = task;
  const findSaved = async () => rows.find((row) => row.task === reservation);

  const result = await publishReserved(
    async () => {
      rows.push(revision(rows, draft, task));
      throw new Error("Pane unavailable");
    },
    findSaved,
    async () => {
      reservation = "";
    },
  );

  const saved = await findSaved();
  assert.equal(result.details, rows[0]);
  assert.equal(saved?.artifact, rows[0]?.artifact);
  assert.equal(saved?.version, 1);
});

test("a rejected save releases the reservation for a corrected attempt", async () => {
  let reservation = "task";

  await assert.rejects(
    publishReserved(
      async () => {
        revision([], { ...draft, title: " " }, reservation);
        throw new Error("Invalid title was accepted");
      },
      async () => undefined,
      async () => {
        reservation = "";
      },
    ),
    /Provide a title/,
  );
  assert.equal(reservation, "");
});
