import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import {
  BACKGROUND_CONTEXT as context,
  PI_WORKSPACE,
} from "@earendil-works/pi-roam/v1";
import { owner, testServer } from "@earendil-works/pi-roam/v1/testing";
import { browseMachineHome } from "../src/files.ts";
import { readMachinePorts, readMachines } from "../src/machine-settings.ts";

test("machine settings read the Pi's machine and its port state", async () => {
  const server = await testServer({ bases: "installed" }, context);
  try {
    const identity = await owner(server, context);
    const client = await server.client(identity, context);
    const machines = await readMachines(client, context);
    const local = machines.find(({ name }) => name === "This device");
    assert.ok(local);
    assert.equal(local.status, "ready");
    const state = await readMachinePorts(
      client,
      PI_WORKSPACE,
      local.machine,
      context,
    );
    assert.equal(state.ports.length, 0);
    assert.equal(state.status, "none");
    await writeFile(join(server.home, "visible.txt"), "Visible");
    await writeFile(join(server.home, ".hidden.txt"), "Hidden");
    const listing = await browseMachineHome(
      client,
      PI_WORKSPACE,
      local.machine,
      "",
      "",
      1,
      context,
    );
    assert.equal(listing.kind, "folder");
    const names = listing.rows?.map(({ name }) => name) ?? [];
    assert.ok(names.includes("visible.txt"));
    assert.ok(names.indexOf(".hidden.txt") > names.indexOf("visible.txt"));
  } finally {
    await server.close(context);
  }
});
