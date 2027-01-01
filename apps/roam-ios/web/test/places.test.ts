import assert from "node:assert/strict";
import { it } from "node:test";
import {
  BACKGROUND_CONTEXT as context,
  idOf,
  PI_WORKSPACE,
  ThingsList,
  until,
  Workspace,
  withTicks,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { AgentKind } from "@earendil-works/pi-roam/v1/sessions";
import { owner, testServer } from "@earendil-works/pi-roam/v1/testing";
import { JSDOM } from "jsdom";
import { type Places, startLocation, watchPlaces } from "../src/places.ts";
import { makeSession } from "../src/project-overview.ts";

it("follows a new project, its configured folder, and the machine catalog", async () => {
  const server = await testServer({ bases: "installed" }, context);
  const dom = new JSDOM("", { pretendToBeVisual: true });
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
  });
  try {
    const identity = await owner(server, context);
    const client = await server.client(identity, context);
    const root = await client.get(
      Workspace,
      { workspace: PI_WORKSPACE },
      context,
    );
    const make = withTicks<typeof Workspace, ["make"]>(root, "make");
    assert.ok(make);
    const initial = Promise.withResolvers<Places>();
    const updated = Promise.withResolvers<Places>();
    let latest: Places | undefined;
    const stop = watchPlaces(client, PI_WORKSPACE, (places) => {
      latest = places;
      if (places.withoutProject && places.machines.some((row) => row.available))
        initial.resolve(places);
      if (
        places.projects.some(
          (row) => row.name === "Where test" && row.folder && row.machineName,
        )
      )
        updated.resolve(places);
    });
    const timer = setTimeout(() => {
      initial.reject(new Error("No Home places"));
      updated.reject(new Error(`No project folder: ${JSON.stringify(latest)}`));
    }, 5000);
    try {
      await initial.promise;
      const { workspace } = await make.makeWorkspace(
        {
          kind: Project.name,
          name: "Where test",
          input: { folder: process.cwd() },
        },
        context,
      );
      const catalog = await updated.promise;
      const project = catalog.projects.find(({ id }) => id === workspace);
      assert.equal(project?.folder, process.cwd());
      assert.equal(project?.available, true);

      const readBack = async (
        session: Awaited<ReturnType<typeof makeSession>>,
      ) => {
        const place = await client.get(
          Workspace,
          { workspace: session },
          context,
        );
        const list = await client.get(
          ThingsList,
          { workspace: session, kind: AgentKind.name, from: "here" },
          context,
        );
        const rows = await until(
          list.list,
          (value) => value.rows.length > 0,
          context,
        );
        const thing = rows.rows[0] && idOf(AgentKind, rows.rows[0]);
        assert.ok(thing);
        const agent = await client.get(
          AgentKind.contract,
          { workspace: session, thing },
          context,
        );
        try {
          return {
            parent: place.info.value.parent,
            location: await until(
              agent.location,
              (value) => value !== null,
              context,
            ),
          };
        } finally {
          agent.release();
          list.release();
          place.release();
        }
      };
      const nestedSession = await makeSession(
        client,
        workspace,
        context,
        undefined,
        startLocation(workspace, ""),
      );
      const nested = await readBack(nestedSession);
      assert.equal(nested.parent, workspace);
      assert.equal(nested.location?.folder, process.cwd());
      const machine = project?.machine;
      assert.ok(machine);
      const chosenSession = await makeSession(
        client,
        PI_WORKSPACE,
        context,
        undefined,
        startLocation("", machine),
      );
      const withoutSession = await makeSession(
        client,
        PI_WORKSPACE,
        context,
        undefined,
        startLocation("", ""),
      );
      const chosen = await readBack(chosenSession);
      const without = await readBack(withoutSession);
      assert.equal(chosen.parent, root.info.value.workspace);
      assert.equal(without.parent, chosen.parent);
      assert.equal(chosen.location?.machine, machine);
      assert.ok(chosen.location?.folder && without.location?.folder);
      assert.notEqual(chosen.location.folder, without.location.folder);
    } finally {
      clearTimeout(timer);
      stop();
    }
  } finally {
    await server.close(context);
    dom.window.close();
  }
});
