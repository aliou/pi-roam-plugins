import { bool, method, obj, str } from "@earendil-works/pi-roam/v1";
import { chord, defineTool } from "@earendil-works/pi-roam/v1/worker";
import { Shows } from "@earendil-works/pi-roam/v1/worker/harness";
import { studioPlugin } from "../plugin.ts";
import { Draft, Manifest, Revision } from "./contract.ts";
import { readPlate } from "./plate.ts";

export const Store = studioPlugin.local("store", {
  version: 1,
  params: {},
  members: {
    manifest: Manifest,
    save: method(
      obj({ draft: Draft, task: str() }),
      obj({ row: Revision, fresh: bool() }),
    ),
    read: method(obj({ task: str() }), str()),
  },
});
export const publishTool = defineTool({
  name: "publish_3d",
  description:
    "Publish a complete 3D scene. For an edit supply the artifact ID and current base version.",
  parameters: Draft,
  executionMode: "sequential",
  replay: "safe",
  async execute(draft, api, context) {
    const plate = readPlate(draft.source);
    const { row, fresh } = await chord(async (ctx) => {
      const store = await ctx.get(Store, {});
      return store.save({ draft, task: String(api.taskId) }, ctx);
    }, context);
    if (fresh)
      await chord(async (ctx) => {
        const shows = await ctx.get(Shows, {});
        return shows.showPart(
          { part: studioPlugin.id("pane"), value: row.artifact },
          ctx,
        );
      }, context);
    return {
      output: [
        {
          type: "text" as const,
          text: JSON.stringify({ ...row, volumeMm3: plate?.volume }),
        },
      ],
      details: row,
    };
  },
});
