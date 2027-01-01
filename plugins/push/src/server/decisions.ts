import {
  checkValue,
  obj,
  Question,
  QuestionFields,
  type RequestInboxPage,
  type SelectionRow,
  type Static,
} from "@earendil-works/pi-roam/v1";
import { ReadAt, SessionSummary } from "@earendil-works/pi-roam/v1/sessions";
import type { Device } from "../contract.ts";

export type RequestRow = Static<typeof RequestInboxPage>["rows"][number];
type Event = keyof Device["events"];

export type Notice = {
  event: Event;
  session: string;
  request: string;
  title: string;
  detail: string;
  at: number;
};

const QuestionPreview = obj(QuestionFields);

function question(value: unknown): value is Static<typeof QuestionPreview> {
  return checkValue(QuestionPreview, value) === undefined;
}

function isSummary(value: unknown): value is SessionSummary {
  return checkValue(SessionSummary.schema, value) === undefined;
}

export function summary({
  summary,
}: Pick<SelectionRow, "summary">): SessionSummary | undefined {
  return isSummary(summary) ? summary : undefined;
}

export type RunSnapshot = Pick<SessionSummary, "run" | "answeredAt">;

export function changesOf(
  previous: RunSnapshot | undefined,
  row: Pick<SelectionRow, "row" | "summary" | "name" | "touchedAt">,
): Notice[] {
  const state = summary(row);
  if (!state) return [];
  const base = { session: row.row, title: row.name, request: "" };
  const notices: Notice[] = [];
  if (
    (state.run === "idle" || state.run === "busy") &&
    state.answeredAt > (previous?.answeredAt ?? 0)
  ) {
    notices.push({ ...base, event: "done", detail: "", at: state.answeredAt });
  }
  if (
    state.run !== previous?.run &&
    (state.run === "failed" || state.run === "stopped")
  ) {
    notices.push({
      ...base,
      event: state.run === "failed" ? "blocked" : "stopped",
      detail: state.reason ?? "",
      at: row.touchedAt,
    });
  }
  return notices;
}

export function newRequests(
  seen: ReadonlySet<string>,
  rows: readonly RequestRow[],
): Notice[] {
  return rows.flatMap((row) => {
    if (seen.has(row.request) || row.outcome !== null || !row.canAnswer)
      return [];
    return [
      {
        event: "needs-you",
        session: row.conversation?.session ?? "",
        request: row.request,
        title: row.place,
        detail:
          row.type === Question.name && question(row.input)
            ? row.input.question
            : "",
        at: row.raisedAt,
      },
    ];
  });
}

export function allowed(
  device: Pick<Device, "level" | "events">,
  event: Event,
): boolean {
  switch (device.level) {
    case "all":
      return true;
    case "most":
      return event !== "stopped";
    case "needs-you":
      return event === "needs-you";
    case "custom":
      return device.events[event];
    case "off":
      return false;
  }
}

export function answerDecision(
  row: Pick<SelectionRow, "summary" | "marks"> | undefined,
  answeredAt: number,
): "drop" | "wait" | "send" {
  if (!row) return "drop";
  const state = summary(row);
  const read = row.marks[ReadAt.name];
  if (
    state?.answeredAt !== answeredAt ||
    (typeof read === "number" && read >= answeredAt)
  )
    return "drop";
  if (state.run === "idle") return "send";
  if (state.run === "busy") return "wait";
  return "drop";
}

const bodies: Record<Event, string> = {
  done: "Finished a run",
  "needs-you": "Needs your answer",
  blocked: "A run failed",
  stopped: "A run stopped",
};

export function payloadOf(notice: Notice, previews: boolean) {
  const { event, session, request, title, detail } = notice;
  let body = bodies[event];
  if (event === "needs-you" && detail)
    body = previews ? detail : "Asked you a question";
  if ((event === "blocked" || event === "stopped") && detail)
    body = `${body}: ${detail}`;
  const roam: { event: Event; session: string; request?: string } = {
    event,
    session,
  };
  if (request) roam.request = request;
  return {
    aps: {
      alert: { title: title.slice(0, 100), body: body.slice(0, 500) },
      sound: "default",
      "thread-id": session,
    },
    roam,
  };
}
