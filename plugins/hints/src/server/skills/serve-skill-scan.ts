import {
  type FacetHost,
  forbidden,
  invalid,
  type PiRoamPrincipal,
} from "@earendil-works/pi-roam/v1";
import { callerOfPrincipal, Things } from "@earendil-works/pi-roam/v1/server";
import {
  MachineConnections,
  reachMachine,
} from "@earendil-works/pi-roam/v1/server/environments";
import { placeReachNow } from "@earendil-works/pi-roam/v1/server/files";
import { SkillScan } from "../../contract.ts";
import { messages } from "../../messages.ts";
import { machineFiles } from "./machine-files.ts";
import { scanSkills } from "./scan-skills.ts";

export function serveSkillScan(host: FacetHost<PiRoamPrincipal>): void {
  host.serve(SkillScan, ({ workspace, machine }, principal, self) => {
    const caller = callerOfPrincipal(principal);
    const things = self.get(Things, {});
    const keep = self.registry(MachineConnections);
    return {
      scan: async ({ "completion-file": completionFile }, ctx) => {
        const at = { workspace, machine };
        const reach = await placeReachNow(things, at, caller, ctx);
        if (reach.kind === "none")
          throw forbidden(reach.denial.text, { message: reach.denial.message });
        const on = await reachMachine(
          things,
          keep.value,
          workspace,
          machine,
          ctx,
        );
        if (on === undefined)
          throw invalid("args", `hints: no machine ${machine}`, {
            message: messages.message("unreachable"),
          });
        const files = machineFiles(on, reach, ctx);
        return scanSkills(files, machine, on.home, completionFile);
      },
    };
  });
}
