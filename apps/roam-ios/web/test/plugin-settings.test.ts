import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { owner, person, testServer } from "@earendil-works/pi-roam/v1/testing";
import { pluginAction, readPluginSettings } from "../src/plugin-settings.ts";

test("plugin settings read back switches and respect Roam's required plugins and owner permission", async () => {
  const server = await testServer({ bases: "installed" }, context);
  try {
    const name = "test.mobile-switch";
    const dir = join(server.userRoot, "mobile-switch");
    await mkdir(dir);
    await writeFile(
      join(dir, "plugin.json"),
      JSON.stringify({
        name,
        version: "1.0.0",
        title: "Mobile switch",
        description: "Test plugin.",
      }),
    );
    await writeFile(
      join(dir, "server.ts"),
      'import { defineFacet } from "@earendil-works/pi-roam/v1";\nexport default defineFacet(() => {});\n',
    );
    await server.apply(context);
    const identity = await owner(server, context);
    const client = await server.client(identity, context);
    const before = await readPluginSettings(client, context);
    assert.equal(
      before.rows.find((row) => row.manifestName === name)?.on,
      true,
    );
    const disabled = await pluginAction(client, "switch", name, "off", context);
    assert.equal(disabled, "delivered");
    const off = await readPluginSettings(client, context);
    assert.equal(off.rows.find((row) => row.manifestName === name)?.on, false);
    const enabled = await pluginAction(client, "switch", name, "on", context);
    assert.equal(enabled, "delivered");
    const on = await readPluginSettings(client, context);
    assert.equal(on.rows.find((row) => row.manifestName === name)?.on, true);
    const required = on.rows.find(
      (row) => row.on === null && row.state === "loaded" && row.manifestName,
    );
    assert.ok(required);
    assert.equal(required.canSwitch, false);
    const refused = await pluginAction(
      client,
      "switch",
      required.manifestName,
      "off",
      context,
    );
    assert.equal(refused, "refused");
    const guest = await person(server, { name: "Guest" }, context);
    const readOnly = await server.client(guest, context);
    await assert.rejects(readPluginSettings(readOnly, context));
    await assert.rejects(
      pluginAction(readOnly, "switch", name, "off", context),
    );
  } finally {
    await server.close(context);
  }
});
