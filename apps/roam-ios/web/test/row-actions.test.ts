import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ArchivedPlace,
  BACKGROUND_CONTEXT as context,
  Workspace,
} from "@earendil-works/pi-roam/v1";
import { MyPreferences } from "@earendil-works/pi-roam/v1/preferences";
import { ReadAt } from "@earendil-works/pi-roam/v1/sessions";
import {
  ids,
  owner,
  TEST_MODEL_PROVIDER,
  testHarness,
  testServer,
} from "@earendil-works/pi-roam/v1/testing";
import { mutateRow, readRowActions } from "../src/row-actions.ts";
import { writeReadMark } from "../src/session-marks.ts";
import {
  readDefaultDetail,
  readSettings,
  writeDefaultDetail,
} from "../src/settings.ts";
import { watchTheme } from "../src/theme-preferences.ts";

test("settings preferences are read back from Roam", async () => {
  const server = await testServer({ bases: "installed" }, context);
  try {
    const identity = await owner(server, context);
    const client = await server.client(identity, context);
    try {
      const defaultDetail = await readDefaultDetail(client, context);
      assert.equal(defaultDetail, 2);
      await writeDefaultDetail(client, 4, context);
      const theme = watchTheme(client, () => {});
      await theme.set("pi.chrome.theme", "dark");
    } finally {
      await client.close(context);
    }
    const reader = await server.client(identity, context);
    try {
      const savedDetail = await readDefaultDetail(reader, context);
      assert.equal(savedDetail, 4);
      const appearance = await reader.get(
        MyPreferences,
        { key: "pi.chrome.theme" },
        context,
      );
      try {
        const current = await appearance.current.watch(context);
        assert.equal(current.value.value, "dark");
        await current.stop();
      } finally {
        appearance.release();
      }
    } finally {
      await reader.close(context);
    }
  } finally {
    await server.close(context);
  }
});

test("row actions update server pins, name, read position and archive placement", async () => {
  const server = await testServer(
    { bases: "installed", plugins: [TEST_MODEL_PROVIDER] },
    context,
  );
  try {
    const worker = await testHarness(
      server,
      { settings: "agent thing", plugins: [] },
      context,
    );
    try {
      const identity = await owner(server, context);
      const client = await server.client(identity, context);
      try {
        const id = worker.session;
        await mutateRow(client, id, "pin", "", context);
        const pinned = await readRowActions(client, id, false, context);
        assert.equal(pinned.pinned, true);
        await mutateRow(client, id, "unpin", "", context);
        const unpinned = await readRowActions(client, id, false, context);
        assert.equal(unpinned.pinned, false);
        await mutateRow(client, id, "rename", "Renamed", context);
        const place = await client.get(Workspace, { workspace: id }, context);
        assert.equal(place.info.value.name, "Renamed");
        const parent = place.info.value.parent;
        assert.ok(parent);
        await writeReadMark(client, id, ids.epochMs(100), context);
        const container = await client.get(
          Workspace,
          { workspace: parent },
          context,
        );
        const watch = await container.children.watch(context);
        try {
          const row = watch.value.rows.find(
            ({ workspace }) => workspace === id,
          );
          assert.equal(row?.presence.kind, "present");
          assert.equal(row.presence.marks[ReadAt.name], 100);
          await assert.rejects(
            writeReadMark(client, id, ids.epochMs(0), context),
            /only rises/,
          );
        } finally {
          await watch.stop();
        }
        await mutateRow(client, id, "archive", "", context);
        const archive = await client.get(
          ArchivedPlace,
          { workspace: id },
          context,
        );
        assert.equal(archive.parent.value, parent);
        const settings = await readSettings(client, context);
        assert.equal(settings.account?.owner, true);
        assert.deepEqual(
          settings.archive.find((row) => row.id === id),
          {
            id,
            name: "Renamed",
            canRestore: true,
          },
        );
        await mutateRow(client, id, "restore", "", context);
        const updated = await readSettings(client, context);
        const stillArchived = updated.archive.some((row) => row.id === id);
        assert.equal(stillArchived, false);
        const restored = await client.get(
          Workspace,
          { workspace: id },
          context,
        );
        assert.equal(restored.info.value.parent, parent);
        await mutateRow(client, id, "delete", "", context);
        await assert.rejects(client.get(Workspace, { workspace: id }, context));
      } finally {
        await client.close(context);
      }
    } finally {
      await worker.close(context);
    }
  } finally {
    await server.close(context);
  }
});
