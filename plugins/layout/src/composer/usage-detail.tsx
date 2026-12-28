import type { SessionId } from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { SessionSpend } from "@earendil-works/pi-roam/v1/sessions";
import {
  type ConversationView,
  Popover,
  useHeld,
  useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useMachines } from "@earendil-works/pi-roam/v1/web/environments";
import { useConversationLocation } from "@earendil-works/pi-roam/v1/web/sessions";
import type { ReactNode } from "react";
import { messages } from "../messages.ts";
import { FolderPath } from "./folder-path.tsx";
import { formatCost, formatShare, formatTokens } from "./format.ts";
import {
  conversationPrompt,
  hitRate,
  newestUsage,
  promptOf,
  sessionCost,
} from "./usage.ts";
import styles from "./usage-detail.module.css";

type PartKind = "read" | "written" | "input" | "output";
type Part = {
  readonly kind: PartKind;
  readonly label: string;
  readonly value: number;
  readonly shown: string;
};
type SectionProps = {
  readonly title: ReactNode;
  readonly figure: string;
  readonly parts: readonly Part[];
  readonly whole: number;
  readonly foot: { readonly label: string; readonly value: ReactNode };
};

const SPEND = ["spend"] as const;

function Section({ title, figure, parts, whole, foot }: SectionProps) {
  return (
    <section className={styles.section}>
      <header className={styles.head}>
        {title}
        <span>{figure}</span>
      </header>
      <span aria-hidden="true" className={styles.bar}>
        {parts
          .filter(({ value }) => value > 0)
          .map(({ kind, value }) => (
            <span
              data-part={kind}
              key={kind}
              style={{ inlineSize: `${(value / whole) * 100}%` }}
            />
          ))}
      </span>
      <dl className={styles.rows}>
        {parts.map(({ kind, label, shown }) => (
          <div data-part={kind} key={kind}>
            <dt>{label}</dt>
            <dd>{shown}</dd>
          </div>
        ))}
        <div>
          <dt>{foot.label}</dt>
          <dd>{foot.value}</dd>
        </div>
      </dl>
    </section>
  );
}

export function UsageDetail({
  session,
  conversation,
  view,
  used,
  size,
}: {
  readonly session: SessionId;
  readonly conversation: ConversationKey;
  readonly view: ConversationView;
  readonly used: number | undefined;
  readonly size: number | undefined;
}) {
  const { t } = useMessages(messages);
  const spendHold = useHeld(SessionSpend, { session }, SPEND);
  const spend = spendHold.kind === "ready" ? spendHold.held.data.spend : null;
  const cost = spend === null ? undefined : sessionCost(spend);
  const last = newestUsage(view.entries);
  const unknown = t("unknown");
  const share = (rate: number | undefined) =>
    rate === undefined ? unknown : formatShare(rate);
  const tokens = (count: number | undefined) =>
    count === undefined ? unknown : formatTokens(count);
  const money = (dollars: number | undefined) =>
    dollars === undefined ? unknown : formatCost(dollars);
  const prompt = (
    kind: PartKind,
    label: string,
    value: number | undefined,
  ): Part => ({
    kind,
    label,
    value: value ?? 0,
    shown: tokens(value),
  });
  const spent = (
    kind: PartKind,
    label: string,
    value: number | undefined,
  ): Part => ({
    kind,
    label,
    value: value ?? 0,
    shown: money(value),
  });
  const known = size !== undefined && used !== undefined;
  return (
    <div className={styles.detail} data-ad-usage-detail="">
      <Section
        figure={
          known
            ? t("contextShare", formatShare(Math.min(used / size, 1)))
            : unknown
        }
        foot={{
          label: t("contextFree"),
          value: known ? (
            <>
              {formatTokens(Math.max(size - used, 0))}{" "}
              <small>{t("contextOf", formatTokens(size))}</small>
            </>
          ) : (
            unknown
          ),
        }}
        parts={[prompt("read", t("contextUsed"), used)]}
        title={<Popover.Title>{t("context")}</Popover.Title>}
        whole={size ?? used ?? 1}
      />
      <Section
        figure={share(hitRate(last))}
        foot={{
          label: t("cacheConversation"),
          value: share(hitRate(conversationPrompt(view))),
        }}
        parts={[
          prompt("read", t("cacheRead"), last?.cacheRead),
          prompt("written", t("cacheWritten"), last?.cacheWrite),
          prompt("input", t("cacheMissed"), last?.input),
        ]}
        title={<h3>{t("cacheTitle")}</h3>}
        whole={last === undefined ? 1 : promptOf(last)}
      />
      <Section
        figure={money(cost?.costs.total)}
        foot={{ label: t("costLast"), value: money(cost?.last) }}
        parts={[
          spent("input", t("costInput"), cost?.costs.input),
          spent("output", t("costOutput"), cost?.costs.output),
          spent("read", t("costCacheRead"), cost?.costs.cacheRead),
          spent("written", t("costCacheWrite"), cost?.costs.cacheWrite),
        ]}
        title={<h3>{t("costTitle")}</h3>}
        whole={cost?.costs.total ?? 1}
      />
      <Folder conversation={conversation} session={session} />
    </div>
  );
}

function Folder({
  session,
  conversation,
}: {
  readonly session: SessionId;
  readonly conversation: ConversationKey;
}) {
  const { t } = useMessages(messages);
  const where = useConversationLocation(session, conversation);
  const machines = useMachines(session);
  if (where.kind !== "ready" || where.chosen === null) return null;
  const { machine, folder } = where.chosen;
  const host =
    machines.kind === "ready"
      ? machines.rows.find((row) => row.machine === machine)?.name
      : undefined;
  return (
    <dl className={styles.rows}>
      <div>
        <dt>{t("folder")}</dt>
        <dd className={styles.folder}>
          <FolderPath folder={folder} />
        </dd>
      </div>
      {host === undefined ? null : (
        <div>
          <dt>{t("host")}</dt>
          <dd>{host}</dd>
        </div>
      )}
    </dl>
  );
}
