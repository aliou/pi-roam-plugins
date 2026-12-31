import {
  idOf,
  type SessionId,
  type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import {
  type MachineId,
  ThisDevice,
} from "@earendil-works/pi-roam/v1/environments";
import { Files } from "@earendil-works/pi-roam/v1/files";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import {
  inEffectOf,
  useAction,
  useErrorText,
  useHeld,
  useMessages,
  useMessageText,
  useThing,
  useThings,
} from "@earendil-works/pi-roam/v1/web";
import type { SourceProps } from "@earendil-works/pi-roam/v1/web/mentions";
import {
  useConversationLocation,
  useNearestDefaults,
} from "@earendil-works/pi-roam/v1/web/sessions";
import { useEffect, useMemo, useState } from "react";
import {
  COMPLETION_FILE_READ,
  HintsKind,
  type SkillSubject,
} from "../contract.ts";
import { messages } from "../messages.ts";
import {
  matchingSkills,
  type ScanProblem,
  type SkillFiles,
  type SkillHint,
  scanSkills,
} from "./skill-scan.ts";

const HOME_READ = ["home"] as const;

export function SkillSource(props: SourceProps<SkillSubject>) {
  if (!props.base || props.purpose === "open")
    return <Nothing query={props.query} report={props.report} done />;
  if (props.where.session === undefined)
    return <StartPlace {...props} workspace={props.where.workspace} />;
  return (
    <SessionPlace
      {...props}
      session={props.where.session}
      conversation={props.where.conversation}
    />
  );
}
type MachineAt =
  | { readonly kind: "reading" }
  | { readonly kind: "none" }
  | { readonly kind: "failed"; readonly error: string }
  | { readonly kind: "at"; readonly machine: MachineId };
function SessionPlace(
  props: SourceProps<SkillSubject> & {
    readonly session: SessionId;
    readonly conversation: ConversationKey | undefined;
  },
) {
  const { session, conversation, ...rest } = props;
  const location = useConversationLocation(session, conversation);
  const place = useMemo((): MachineAt => {
    if (location.kind === "loading") return { kind: "reading" };
    if (location.kind === "unavailable") return { kind: "none" };
    if (location.kind === "failed")
      return { kind: "failed", error: location.error };
    return location.chosen === null
      ? { kind: "none" }
      : { kind: "at", machine: location.chosen.machine };
  }, [location]);
  return <PlaceAt {...rest} place={place} workspace={rest.where.workspace} />;
}
function StartPlace(
  props: SourceProps<SkillSubject> & { readonly workspace: WorkspaceId },
) {
  const { workspace, ...rest } = props;
  const errorText = useErrorText();
  const nearest = useNearestDefaults(workspace);
  const devices = useThings(workspace, { kind: ThisDevice });
  const home = useMemo((): MachineAt => {
    if (devices.kind === "loading") return { kind: "reading" };
    if (devices.kind === "unavailable") return { kind: "none" };
    if (devices.kind === "failed")
      return { kind: "failed", error: errorText(devices.error) };
    const machine = devices.rows[0]?.thing as MachineId | undefined;
    return machine === undefined ? { kind: "none" } : { kind: "at", machine };
  }, [devices, errorText]);
  const place = useMemo((): MachineAt => {
    if (nearest.kind === "loading") return { kind: "reading" };
    if (nearest.kind === "failed")
      return { kind: "failed", error: nearest.error };
    const chosen = nearest.defaults?.location;
    if (chosen === undefined || chosen === null) return home;
    return {
      kind: "at",
      machine:
        chosen.kind === "folder" ? chosen.location.machine : chosen.machine,
    };
  }, [nearest, home]);
  return <PlaceAt {...rest} place={place} workspace={workspace} />;
}
function PlaceAt({
  place,
  workspace,
  query,
  report,
}: {
  readonly place: MachineAt;
  readonly workspace: WorkspaceId;
  readonly query: string;
  readonly report: SourceProps<SkillSubject>["report"];
}) {
  if (place.kind === "reading")
    return <Nothing query={query} report={report} done={false} />;
  if (place.kind === "none")
    return <Nothing query={query} report={report} done />;
  if (place.kind === "failed")
    return <Nothing query={query} report={report} done error={place.error} />;
  return (
    <MachineSkills
      machine={place.machine}
      workspace={workspace}
      query={query}
      report={report}
    />
  );
}
function MachineSkills({
  machine,
  workspace,
  query,
  report,
}: {
  readonly machine: MachineId;
  readonly workspace: WorkspaceId;
  readonly query: string;
  readonly report: SourceProps<SkillSubject>["report"];
}) {
  const text = useMessageText();
  const home = useHeld(Files, { workspace, machine }, HOME_READ);
  const completionFile = useCompletionFile(workspace);
  if (home.kind === "loading" || completionFile === undefined)
    return <Nothing query={query} report={report} done={false} />;
  if (home.kind === "unavailable")
    return <Nothing query={query} report={report} done error={home.why} />;
  if (home.kind === "failed")
    return <Nothing query={query} report={report} done error={home.error} />;
  const folder = home.held.data.home;
  if (folder.kind !== "found") {
    const error =
      folder.message === undefined ? folder.details : text(folder.message);
    return <Nothing query={query} report={report} done error={error} />;
  }
  return (
    <Scanned
      files={home.held.plain}
      machine={machine}
      home={folder.home}
      completionFile={completionFile}
      query={query}
      report={report}
    />
  );
}
function useCompletionFile(workspace: WorkspaceId): string | undefined {
  const listed = useThings(workspace, { kind: HintsKind });
  const row =
    listed.kind === "ready"
      ? inEffectOf(listed.rows, HintsKind.name)
      : undefined;
  const thing = row === undefined ? undefined : idOf(HintsKind, row);
  const hold = useThing(HintsKind, workspace, thing, COMPLETION_FILE_READ);
  if (listed.kind === "loading") return undefined;
  if (listed.kind !== "ready" || thing === undefined) return "";
  if (hold.kind === "loading") return undefined;
  if (hold.kind !== "ready") return "";
  return hold.held.data["completion-file"];
}
type ScanState =
  | { readonly kind: "reading" }
  | { readonly kind: "ready"; readonly skills: readonly SkillHint[] }
  | { readonly kind: "failed"; readonly error: string };
const PROBLEM_KEYS = {
  json: "completionJson",
  skillsRoots: "completionRoots",
  pinned: "completionPinned",
  tooLarge: "completionTooLarge",
} as const satisfies Record<ScanProblem, string>;
function Scanned({
  files,
  machine,
  home,
  completionFile,
  query,
  report,
}: {
  readonly files: SkillFiles;
  readonly machine: MachineId;
  readonly home: string;
  readonly completionFile: string;
  readonly query: string;
  readonly report: SourceProps<SkillSubject>["report"];
}) {
  const { t } = useMessages(messages);
  const { overlap } = useAction();
  const [state, setState] = useState<ScanState>({ kind: "reading" });
  useEffect(() => {
    let live = true;
    setState({ kind: "reading" });
    void overlap((ctx) =>
      scanSkills(files, machine, home, completionFile, ctx),
    ).then((result) => {
      if (!live) return;
      if (result.kind !== "done") {
        setState({ kind: "failed", error: result.error });
        return;
      }
      const scanned = result.value;
      setState(
        scanned.kind === "skills"
          ? { kind: "ready", skills: scanned.skills }
          : { kind: "failed", error: t(PROBLEM_KEYS[scanned.why]) },
      );
    });
    return () => {
      live = false;
    };
  }, [files, machine, home, completionFile, overlap, t]);
  useEffect(() => {
    if (state.kind === "reading") {
      report({ query, items: [], done: false });
      return;
    }
    if (state.kind === "failed") {
      report({ query, items: [], done: true, error: state.error });
      return;
    }
    report({
      query,
      items: matchingSkills(state.skills, query),
      done: true,
    });
  }, [state, query, report]);
  return null;
}
function Nothing({
  query,
  report,
  done,
  error,
}: {
  readonly query: string;
  readonly report: SourceProps<SkillSubject>["report"];
  readonly done: boolean;
  readonly error?: string;
}) {
  useEffect(() => {
    report(
      error === undefined
        ? { query, items: [], done }
        : { query, items: [], done, error },
    );
  }, [query, report, done, error]);
  return null;
}
