import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { endRoom } from "../src/web/bar/end-room.ts";

describe("the room the title bar's buttons take at the end", () => {
  it("reaches from the free row to the edge, past the gap after the buttons", () => {
    const free = [
      { left: 0, right: 1380 },
      { left: 1436, right: 1440 },
    ];
    assert.equal(endRoom(free, 1440), 60);
  });

  it("is none with a free row, or without a row", () => {
    assert.equal(endRoom([{ left: 0, right: 1440 }], 1440), 0);
    assert.equal(endRoom([], 1440), 0);
  });
});
