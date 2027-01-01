import assert from "node:assert/strict";
import { once } from "node:events";
import {
  contribute,
  defineFacet,
  MyMarks,
  PI_WORKSPACE,
  RequestInbox,
  SelectionList,
  until,
  withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import {
  ServerRuntime,
  serveSelections,
} from "@earendil-works/pi-roam/v1/server";
import { ReadAt, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { probe } from "./plugin.ts";

const Sessions = probe.selection("sessions", {
  kinds: [SessionWorkspace],
  depth: "everything",
  sort: [],
});

export default defineFacet((host) => {
  serveSelections(host, [Sessions]);
  contribute(host, probe.id("observe"), (self) => {
    const runtime = self.registry(ServerRuntime);
    self.onLive(async (ctx) => {
      try {
        const [input] = await once(process, "ad.push-probe:observe", {
          signal: ctx.abortSignal,
        });
        await runtime.value.host.root(
          async (root) => {
            const selection = await root.get(SelectionList, {
              screen: "push-probe",
              selection: Sessions.name,
              workspace: PI_WORKSPACE,
            });
            const inbox = await root.get(RequestInbox, {});
            const listWatch = await selection.list.watch(root);
            const inboxWatch = await inbox.revision.watch(root);
            listWatch.start(async () => {});
            inboxWatch.start(async () => {});
            try {
              process.emit("ad.push-probe:ready");
              const row = () =>
                selection.list.value.rows.find(
                  ({ row }) => row === input.session,
                );
              await until(
                selection.list,
                () => Number(row()?.summary?.answeredAt) > 0,
                withAbortSignal(AbortSignal.timeout(8_000), root),
              );
              const answeredAt = row()?.summary?.answeredAt;
              const marks = await root.get(MyMarks, {});
              await marks.set(
                {
                  workspace: input.session,
                  row: input.session,
                  mark: ReadAt.name,
                  value: answeredAt,
                },
                root,
              );
              await until(
                selection.list,
                () => row()?.marks[ReadAt.name] === answeredAt,
                withAbortSignal(AbortSignal.timeout(8_000), root),
              );
              process.emit("ad.push-probe:read");
              await until(
                selection.list,
                () => row()?.summary?.run === "failed",
                withAbortSignal(AbortSignal.timeout(8_000), root),
              );
              const { rows } = await inbox.actionablePage({ limit: 10 }, root);
              assert.ok(
                rows.some(
                  ({ type, conversation }) =>
                    type === input.question &&
                    conversation?.session === input.session,
                ),
              );
            } finally {
              await inboxWatch.stop();
              await listWatch.stop();
            }
          },
          ctx,
          { principal: input.principal },
        );
        process.emit("ad.push-probe:result", null);
      } catch (error) {
        if (!ctx.abortSignal?.aborted)
          process.emit("ad.push-probe:result", error);
      }
    });
  });
});
