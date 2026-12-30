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
import {
  brief,
  CardHistory,
  type CardRevision,
  evidence,
  handoff,
} from "./contract.ts";

const usage = {
  input: 0,
  output: 0,
  cacheRead: 0,
  cacheWrite: 0,
  totalTokens: 0,
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
};

function source(width: number) {
  const entry = "spacer.part";
  return projectSource({
    entry,
    files: {
      [entry]: `partdown 3
part "Spacer" {
  param width = ${width} mm in 1..10 mm
  sketch outline on xy { shape = rect(width, 2 mm) }
  body = extrude(outline, 2 mm)
}`,
    },
  });
}

export default defineFacet((host) => {
  host.serve(
    CardHistory,
    (_params, _principal, _admitted, scope) => {
      const harness = scope.registry(SessionHarness);
      const store = scope.get(Store, {});
      return {
        seed: (options, ctx) => seed(harness, store, options, ctx),
        derive: async (base, ctx) => {
          const { row } = await store.save(
            {
              task: "derived",
              draft: { title: `Derived ${base.title}`, source: source(8) },
            },
            ctx,
          );
          return row;
        },
        advance: async (base, ctx) => {
          const { row } = await store.save(
            {
              task: "competing",
              draft: {
                artifact: base.artifact,
                base: base.version,
                title: base.title,
                source: source(8),
              },
            },
            ctx,
          );
          return row;
        },
      };
    },
    { admit: () => constant(allow({})) },
  );
});

async function seed(
  open: NativeWatchable<OpenHarness | undefined>,
  store: Reference<typeof Store>,
  { card }: { card: CardRevision },
  ctx: Context,
) {
  const harness = await until(open, Boolean, ctx);
  if (!harness) throw new Error("Session harness unavailable");
  const { row: first } = await store.save(
    {
      draft: { title: "Spacer", source: source(4) },
      task: "original",
    },
    ctx,
  );
  let publication = first;
  if (card !== "initial") {
    const { row } = await store.save(
      {
        draft: {
          artifact: first.artifact,
          base: first.version,
          title: first.title,
          source: source(6),
        },
        task: "latest",
      },
      ctx,
    );
    if (card === "latest") publication = row;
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
          content: [{ type: "text", text: `${handoff}: ${first.artifact}` }],
          details: { conversationId: 2, publication },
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
  return { first, publication };
}
