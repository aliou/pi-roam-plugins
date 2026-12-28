import { type SessionId, withAbortSignal } from "@earendil-works/pi-roam/v1";
import { type ChangedFiles, Vcs } from "@earendil-works/pi-roam/v1/vcs";
import { useAction, useHeld } from "@earendil-works/pi-roam/v1/web";
import { usePaneShown } from "@earendil-works/pi-roam/v1/web/layout";
import {
  useConversationLocation,
  useSessionAgent,
} from "@earendil-works/pi-roam/v1/web/sessions";
import { useEffect, useMemo, useState } from "react";
import { changedRange } from "./changes.ts";

const NO_CHANGES: ChangedFiles = { files: [], folders: [], cut: false };
const NOTHING = [] as const;
const CONVERSATIONS = ["conversations"] as const;

function useChangesRequest(session: SessionId) {
  const shown = usePaneShown();
  const where = useConversationLocation(session, undefined);
  const agent = useSessionAgent(session, CONVERSATIONS);
  const hold = useHeld(Vcs, { session }, NOTHING);
  const at = where.kind === "ready" ? where.chosen : null;
  const busy =
    agent.kind === "ready" &&
    agent.held.data.conversations.rows.some(({ run }) => run.kind === "busy");
  const review = hold.kind === "ready" ? hold.held.plain : undefined;
  return useMemo(
    () =>
      shown && review !== undefined && at !== null
        ? { review, at, busy }
        : undefined,
    [shown, review, at, busy],
  );
}

export function useChanges(session: SessionId): ChangedFiles | undefined {
  const [changes, setChanges] = useState<ChangedFiles>();
  const { overlap } = useAction();
  const request = useChangesRequest(session);
  useEffect(() => {
    if (request === undefined) return;
    const { review, at } = request;
    const reading = new AbortController();
    const read = overlap(async (ctx) => {
      const context = withAbortSignal(reading.signal, ctx);
      const found = await review.stack({ at }, context);
      if (found.kind === "none") return undefined;
      const range = changedRange(found.stack);
      return range === undefined
        ? NO_CHANGES
        : review.files({ at, range }, context);
    });
    void read.then((result) => {
      if (reading.signal.aborted) return;
      setChanges(result.kind === "done" ? result.value : undefined);
    });
    return () => reading.abort();
  }, [overlap, request]);
  return changes;
}
