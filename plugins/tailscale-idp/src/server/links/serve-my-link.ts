import {
  type FacetHost,
  forbidden,
  type PiRoamPrincipal,
} from "@earendil-works/pi-roam/v1";
import { type Link, MyLink } from "../../contract.ts";
import { ClientStore } from "../settings/client-store.ts";
import { LinkStore } from "./link-store.ts";

export function serveMyLink(host: FacetHost<PiRoamPrincipal>): void {
  host.serve(MyLink, (_params, principal, self) => {
    if (principal.kind !== "person")
      throw forbidden("tailscale-idp: a link is a person's own");
    const { person } = principal;
    const { client } = self.get(ClientStore, {});
    const linkStore = self.get(LinkStore, {});
    const links = self.list("links", [[linkStore.links.ofPerson, { person }]]);
    return {
      link: self.derive(
        [client, links.value],
        ([{ issuer, hasSecret }, { rows }]): Link => {
          if (!hasSecret) return { kind: "not-configured" };
          const link = rows.find((row) => row.issuer === issuer);
          return link === undefined
            ? { kind: "none" }
            : { kind: "linked", account: link.account };
        },
      ),
      unlink: (ctx) => linkStore.unlink({ person }, ctx),
    };
  });
}
