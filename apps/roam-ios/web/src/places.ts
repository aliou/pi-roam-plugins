import type { Host, Principal } from "@earendil-works/chord";
import { HostProvider } from "@earendil-works/chord/react";
import {
  checkValue,
  mayMake,
  PI_WORKSPACE,
  Pi,
  Workspace,
  type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { MachineId, ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import {
  type LocationChoiceInputOrNull,
  SessionWorkspace,
} from "@earendil-works/pi-roam/v1/sessions";
import {
  useHeld,
  useRolePlaces,
  useThings,
} from "@earendil-works/pi-roam/v1/web";
import { useMachines } from "@earendil-works/pi-roam/v1/web/environments";
import { useNearestDefaults } from "@earendil-works/pi-roam/v1/web/sessions";
import { createElement, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";

type ProjectLocation = {
  folder: string | null;
  machine: string | null;
  machineName: string | null;
  available: boolean;
};

export type Places = {
  projects: ({ id: string; name: string } & ProjectLocation)[];
  machines: { id: string; name: string; available: boolean; icon: string }[];
  withoutProject: boolean;
  canCreateProject: boolean;
  creationMachines: Places["machines"];
};

const MAKES = { makes: SessionWorkspace } as const;
const DEVICE = { kind: ThisDevice } as const;

export function startLocation(
  project: string,
  machine: string,
): LocationChoiceInputOrNull | undefined {
  if (!machine) return project ? undefined : null;
  if (checkValue(MachineId, machine) !== undefined)
    throw new Error("Invalid machine choice.");
  return { kind: "scratch", machine: machine as MachineId };
}

function available(
  row: Extract<
    ReturnType<typeof useMachines>,
    { kind: "ready" }
  >["rows"][number],
) {
  return row.status !== "unavailable" && row.access === "use" && row.agentsWork;
}

function ProjectReader({
  workspace,
  report,
}: {
  workspace: WorkspaceId;
  report: (location: ProjectLocation) => void;
}) {
  const defaults = useNearestDefaults(workspace);
  const machines = useMachines(workspace);
  const location =
    defaults.kind === "ready" ? defaults.defaults?.location : undefined;
  const folder = location?.kind === "folder" ? location.location.folder : null;
  const machine =
    location?.kind === "folder"
      ? location.location.machine
      : (location?.machine ?? null);
  const row =
    machines.kind === "ready"
      ? machines.rows.find((row) => row.machine === machine)
      : undefined;
  const name = row?.name ?? null;
  const canChoose =
    defaults.kind === "ready" &&
    (machine === null || (row !== undefined && available(row)));
  useEffect(() => {
    report({ folder, machine, machineName: name, available: canChoose });
  }, [folder, machine, name, canChoose, report]);
  return null;
}

function Reader({
  workspace,
  report,
}: {
  workspace: WorkspaceId;
  report: (places: Places) => void;
}) {
  const root = useHeld(Workspace, { workspace: PI_WORKSPACE }, [
    "info",
    "makes",
  ]);
  const global =
    root.kind === "ready" ? root.held.data.info.workspace : PI_WORKSPACE;
  const places = useRolePlaces(global, MAKES);
  const machines = useMachines(workspace || global);
  const creationMachines = useMachines(global);
  const devices = useThings(global, DEVICE);
  const device = devices.kind === "ready" ? devices.rows[0]?.thing : undefined;
  const [locations, setLocations] = useState<Record<string, ProjectLocation>>(
    {},
  );
  const rows = places.kind === "ready" ? places.rows : [];
  const projects = rows.filter((row) => row.kind === Project.name);
  const canCreateProject =
    root.kind === "ready" && mayMake(root.held.data.makes, Project);
  useEffect(() => {
    const list = (hold: typeof machines) =>
      hold.kind === "ready"
        ? hold.rows.map((row) => ({
            id: row.machine,
            name: row.name,
            available: available(row),
            icon: row.machine === device ? "desktopcomputer" : "server.rack",
          }))
        : [];
    report({
      projects: projects.flatMap((row) => {
        const location = locations[row.workspace];
        return location
          ? [{ id: row.workspace, name: row.name, ...location }]
          : [];
      }),
      machines: list(machines),
      creationMachines: list(creationMachines),
      canCreateProject,
      withoutProject: rows.some((row) => row.kind === Pi.name),
    });
  }, [
    projects,
    rows,
    locations,
    machines,
    creationMachines,
    canCreateProject,
    device,
    report,
  ]);
  return projects.map(({ workspace }) =>
    createElement(ProjectReader, {
      key: workspace,
      workspace,
      report: (next) =>
        setLocations((current) =>
          JSON.stringify(current[workspace]) === JSON.stringify(next)
            ? current
            : { ...current, [workspace]: next },
        ),
    }),
  );
}

export function watchPlaces<P extends Principal>(
  host: Host<P>,
  workspace: WorkspaceId,
  report: (places: Places) => void,
) {
  const root = createRoot(document.createElement("div"));
  root.render(
    createElement(
      HostProvider<P>,
      { host },
      createElement(Reader, { workspace, report }),
    ),
  );
  return () => root.unmount();
}
