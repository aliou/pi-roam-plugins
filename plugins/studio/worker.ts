import { defineFacet, eq, query, str } from "@earendil-works/pi-roam/v1";
import { admitBySessionAccess } from "@earendil-works/pi-roam/v1/worker";
import { HarnessPlugins } from "@earendil-works/pi-roam/v1/worker/harness";
import { studioPlugin } from "./plugin.ts";
import { Store } from "./src/artifacts.ts";
import { compile } from "./src/compile.ts";
import { Library, Manifest } from "./src/contract.ts";
import { createDesignerExtension } from "./src/designer/index.ts";
import { applyRevision, revision } from "./src/history.ts";

const History = studioPlugin.document("history", {
  schema: Manifest,
  version: 1,
  persist: true,
  initial: () => ({ revisions: [] }),
  checkpointWhen: (_value, _ops, info) => info.deltasSinceBase >= 32,
});
const Sources = studioPlugin.table("sources", {
  version: 1,
  columns: { task: str(), source: str() },
  key: ["task"],
});
export default defineFacet((host, self) => {
  host.serve(Store, (_, scope) => {
    const manifest = scope.document(History);
    const sources = scope.table(Sources);
    return {
      manifest,
      save: ({ draft, task }, ctx) =>
        scope.tx(async (tx) => {
          const history = await tx.draft(manifest);
          const row = revision(history.revisions, draft, task);
          const fresh = !history.revisions.some((r) => r.task === task);
          if (fresh) {
            history.revisions.push(row);
            tx.put(sources, { task, source: draft.source });
          }
          return { row, fresh };
        }, ctx),
      read: ({ task }, ctx) =>
        scope.tx(async (tx) => {
          const page = await tx.page(
            sources,
            query(Sources).where((r) => eq(r.task, task)),
            1,
          );
          return page.items[0]?.source ?? "";
        }, ctx),
    };
  });
  host.serve(
    Library,
    (_params, _principal, _admitted, scope) => {
      const store = scope.get(Store, {});
      return {
        manifest: () => store.manifest,
        source: (args, ctx) => store.read(args, ctx),
        apply: (args, ctx) =>
          applyRevision(store.manifest.value.revisions, args, {
            read: (task) => store.read({ task }, ctx),
            save: async (draft, task) => {
              const { row } = await store.save({ draft, task }, ctx);
              return row;
            },
            compile: (project) => compile(project, { signal: ctx.abortSignal }),
          }),
      };
    },
    { admit: admitBySessionAccess(Library) },
  );
  self.contribute(HarnessPlugins, [createDesignerExtension()]);
});
