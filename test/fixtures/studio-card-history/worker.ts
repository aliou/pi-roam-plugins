import {
  allow,
  type Context,
  constant,
  defineFacet,
  type NativeWatchable,
  type Reference,
  until,
} from "@earendil-works/pi-roam/v1";
import {
  AssistantEntry,
  ROOT_CONVERSATION_ID as root,
  ToolResultEntry,
} from "@earendil-works/pi-roam/v1/worker";
import {
  type OpenHarness,
  SessionHarness,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { Store } from "../../../plugins/studio/src/artifacts.ts";
import { DESIGN_TOOL } from "../../../plugins/studio/src/contract.ts";
import { projectSource } from "../../../plugins/studio/src/project.ts";
import { brief, CardHistory, evidence, handoff } from "./contract.ts";

const usage = {
  input: 0,
  output: 0,
  cacheRead: 0,
  cacheWrite: 0,
  totalTokens: 0,
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
};

function source(width: number, repeatedParts: boolean) {
  const entry = "spacer.part";
  const files: Record<string, string> = {
    [entry]: `partdown 3
part "Spacer" {
  param width = ${width} mm in 1..10 mm
  sketch outline on xy { shape = rect(width, 2 mm) }
  body = extrude(outline, 2 mm)
  frame seat = place(origin: [0, 0, 0], z: [0, 0, 1])
  frame mount = place(origin: [0, 0, 2 mm], z: [0, 0, 1])
}`,
  };
  if (!repeatedParts) return projectSource({ entry, files });
  files["pair.asm"] = `partdown 3
assembly "Spacer pair" {
  param travel = 8 mm in 0..12 mm "Travel"
  use base = part("spacer.part")
  use slider = part("spacer.part", width: 3 mm)
  joint slide = prismatic(base.mount, slider.seat, same_way: true, limit: 0..12 mm, at: travel)
}`;
  return projectSource({ entry: "pair.asm", files });
}

export default defineFacet((host) => {
  host.serve(
    CardHistory,
    (_params, _principal, _admitted, scope) => {
      const harness = scope.registry(SessionHarness);
      const store = scope.get(Store, {});
      return {
        seed: (options, ctx) => seed(harness, store, options, ctx),
      };
    },
    { admit: () => constant(allow({})) },
  );
});

async function seed(
  open: NativeWatchable<OpenHarness | undefined>,
  store: Reference<typeof Store>,
  {
    withRevision,
    duplicateTitle,
    repeatedParts,
  }: {
    withRevision: boolean;
    duplicateTitle: boolean;
    repeatedParts: boolean;
  },
  ctx: Context,
) {
  const harness = await until(open, Boolean, ctx);
  if (!harness) throw new Error("Session harness unavailable");
  const { row } = await store.save(
    {
      draft: { title: "Spacer", source: source(4, repeatedParts) },
      task: "original",
    },
    ctx,
  );
  if (withRevision) {
    await store.save(
      {
        draft: {
          artifact: row.artifact,
          base: row.version,
          title: row.title,
          source: source(6, repeatedParts),
        },
        task: "latest",
      },
      ctx,
    );
  }
  if (duplicateTitle) {
    await store.save(
      { draft: { title: row.title, source: source(9, false) }, task: "other" },
      ctx,
    );
  }
  await harness.durable.commit(async (tx) => {
    const timestamp = Date.now();
    const assistant = {
      role: "assistant",
      api: "faux",
      provider: "faux",
      model: "m1",
      usage,
      timestamp,
    } as const;
    await tx.appendEntry(AssistantEntry, root, {
      model: [
        {
          ...assistant,
          stopReason: "toolUse",
          content: [
            {
              type: "toolCall",
              id: "design",
              name: DESIGN_TOOL,
              arguments: { brief, context: evidence },
            },
          ],
        },
      ],
    });
    await tx.appendEntry(ToolResultEntry, root, {
      model: [
        {
          role: "toolResult",
          toolCallId: "design",
          toolName: DESIGN_TOOL,
          content: [{ type: "text", text: `${handoff}: ${row.artifact}` }],
          details: { conversationId: 2, publication: row },
          isError: false,
          timestamp,
        },
      ],
      data: { diagnostics: [] },
    });
    await tx.appendEntry(AssistantEntry, root, {
      model: [
        {
          ...assistant,
          stopReason: "stop",
          content: [{ type: "text", text: "The spacer is ready." }],
        },
      ],
    });
  }, ctx);
  return row;
}
