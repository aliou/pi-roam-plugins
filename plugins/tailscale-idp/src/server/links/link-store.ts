import {
  arr,
  bool,
  eq,
  type FacetHost,
  inArray,
  method,
  nul,
  obj,
  PersonId,
  type PiRoamPrincipal,
  queries,
  query,
  str,
  union,
} from "@earendil-works/pi-roam/v1";
import { SignInFlow } from "@earendil-works/pi-roam/v1/server/sign-in";
import { tailscaleIdpPlugin } from "../../../plugin.ts";
import { PROVIDER } from "../../contract.ts";

const Links = tailscaleIdpPlugin.table("links", {
  version: 1,
  columns: { issuer: str(), subject: str(), person: PersonId, account: str() },
  key: ["issuer", "subject"],
  indexes: { by_person: ["person", "issuer", "subject"] },
});

const Identity = obj({ issuer: str(), subject: str() });
const LinkRow = obj({ issuer: str(), subject: str(), account: str() });

export const LinkStore = tailscaleIdpPlugin.local("link-store", {
  version: 1,
  params: {},
  members: {
    links: queries(LinkRow, { ofPerson: obj({ person: PersonId }) }),
    link: method(
      obj({ identity: Identity, person: PersonId, account: str() }),
      bool(),
    ),
    personOf: method(Identity, union([PersonId, nul()])),
    unlink: method(obj({ person: PersonId })),
    forget: method(obj({ persons: arr(PersonId) })),
  },
});

export function flowSubject(identity: {
  readonly issuer: string;
  readonly subject: string;
}): string {
  return `${identity.issuer} ${identity.subject}`;
}

export function serveLinkStore(host: FacetHost<PiRoamPrincipal>): void {
  host.serve(LinkStore, (_params, self) => {
    const links = self.table(Links);
    const flow = self.get(SignInFlow, {});
    return {
      links: self.queries(
        links,
        {
          map: ({ issuer, subject, account }) => ({ issuer, subject, account }),
        },
        {
          ofPerson: ({ person }: { person: PersonId }) =>
            query(Links)
              .where((row) => eq(row.person, person))
              .orderBy((row) => row.issuer, "asc")
              .orderBy((row) => row.subject, "asc"),
        },
      ),
      link: ({ identity, person, account }, ctx) =>
        self.tx(async (tx) => {
          const held = await tx.get(links, identity);
          if (held !== undefined && held.person !== person) return false;
          tx.put(links, { ...identity, person, account });
          return true;
        }, ctx),
      personOf: (identity, ctx) =>
        self.tx(async (tx) => {
          const row = await tx.get(links, identity);
          return row?.person ?? null;
        }, ctx),
      unlink: async ({ person }, ctx) => {
        const removed = await self.tx(async (tx) => {
          const rows: { issuer: string; subject: string }[] = [];
          const theirs = query(Links).where((row) => eq(row.person, person));
          for await (const { issuer, subject } of tx.rows(links, theirs))
            rows.push({ issuer, subject });
          tx.deleteWhere(links, (row) => eq(row.person, person));
          return rows;
        }, ctx);
        for (const identity of removed)
          await flow.revokeIdentity(
            { provider: PROVIDER, subject: flowSubject(identity) },
            ctx,
          );
        return null;
      },
      forget: ({ persons }, ctx) =>
        self.tx(async (tx) => {
          tx.deleteWhere(links, (row) => inArray(row.person, persons));
          return null;
        }, ctx),
    };
  });
}
