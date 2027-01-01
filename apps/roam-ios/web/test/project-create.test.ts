import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { it } from "node:test";
import {
  BACKGROUND_CONTEXT as context,
  until,
} from "@earendil-works/pi-roam/v1";
import { Machines } from "@earendil-works/pi-roam/v1/environments";
import {
  owner,
  person,
  testServer,
  thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import { createProject, projectFolders } from "../src/project-create.ts";
import { readProject } from "../src/project-overview.ts";

it("browses real folders and makes a project in the selected folder and machine", async () => {
  const server = await testServer({ bases: "installed" }, context);
  try {
    const identity = await owner(server, context);
    const client = await server.client(identity, context);
    const store = await thingsStore(server.host, context);
    const machines = await client.get(
      Machines,
      { workspace: store.pi },
      context,
    );
    const listing = await until(
      machines.machines,
      (value) => value.rows.length > 0,
      context,
    );
    const machine = listing.rows[0]?.machine;
    assert.ok(machine);
    const folder = join(server.home, "sample");
    await mkdir(folder);
    await mkdir(join(server.home, ".hidden"));
    const outside = join(dirname(server.home), "outside");
    await mkdir(outside);
    await writeFile(join(server.home, "not-a-folder.txt"), "file");

    const home = await projectFolders(client, machine, "", context);
    assert.equal(home.path, server.home);
    assert.equal(home.up, dirname(server.home));
    assert.equal(home.rows.at(-1)?.name, ".hidden");
    const above = await projectFolders(client, machine, home.up ?? "", context);
    assert.equal(
      above.rows.find((row) => row.name === "outside")?.path,
      outside,
    );
    const typed = await projectFolders(client, machine, outside, context);
    assert.equal(typed.path, outside);
    assert.equal(home.rows.find((row) => row.name === "sample")?.path, folder);
    assert.ok(!home.rows.some((row) => row.name === "not-a-folder.txt"));
    const reached = await projectFolders(client, machine, folder, context);
    assert.equal(reached.path, folder);
    assert.equal(reached.up, home.path);
    await assert.rejects(
      projectFolders(client, machine, join(server.home, "missing"), context),
    );
    await assert.rejects(
      createProject(
        client,
        "Missing",
        machine,
        join(server.home, "missing"),
        context,
      ),
    );

    const id = await createProject(
      client,
      "Sample",
      machine,
      reached.path,
      context,
    );
    const project = await readProject(client, id, context);
    assert.equal(project.name, "Sample");
    assert.equal(project.location, folder);
    assert.equal(project.machine, listing.rows[0]?.name);
    const saved = await store.workspace(id, context);
    assert.equal(saved?.parent, store.pi);

    const viewer = await person(
      server,
      { name: "Reader", in: [store.pi], role: "viewer" },
      context,
    );
    const readOnly = await server.client(viewer, context);
    await assert.rejects(
      projectFolders(readOnly, machine, "", context),
      /permission/,
    );
    await assert.rejects(
      createProject(readOnly, "Refused", machine, folder, context),
      /permission/,
    );
  } finally {
    await server.close(context);
  }
});
