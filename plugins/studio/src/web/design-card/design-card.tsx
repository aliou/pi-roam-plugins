import type { SessionId } from "@earendil-works/pi-roam/v1";
import { useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import type {
  ItemCall,
  ToolCard,
} from "@earendil-works/pi-roam/v1/web/transcript";
import { Library } from "../../contract.ts";
import { useOpenDesign } from "../design-tabs.ts";
import { BuildIcon } from "../pane.tsx";
import type { RevisionTarget } from "../pane-route.ts";
import styles from "./design-card.module.css";
import { designCardState, publishedTarget } from "./design-card-state.ts";
import { DesignThumbnail } from "./design-thumbnail.tsx";
import { messages } from "./messages.ts";

export const designCard: ToolCard = {
  result: DesignCard,
  detail: DesignCard,
  input: () => null,
  description: () => "",
  describe: () => ({ kind: "tool", verb: messages.message("stepTitle") }),
  summary: (count, place) => ({
    message: messages.message("steps", place),
    count,
  }),
};

function DesignCard({ call }: { readonly call: ItemCall }) {
  const { t } = useMessages(messages);
  const state = designCardState(call);
  if (state.kind === "ready")
    return <PublishedCard session={call.session} {...state} />;
  return (
    <div
      className={styles.card}
      data-state={state.kind}
      role={state.kind === "working" ? "status" : undefined}
    >
      <span className={styles.icon}>
        <BuildIcon />
      </span>
      <CardCopy title={t("title")} subtitle={t(state.kind)} />
    </div>
  );
}

function PublishedCard({
  session,
  target,
  title,
}: {
  session: SessionId;
  target: RevisionTarget;
  title: string;
}) {
  const { t } = useMessages(messages);
  const openDesign = useOpenDesign(session);
  const library = useHeld(Library, { session }, ["manifest"]);
  const revisions =
    library.kind === "ready" ? library.held.data.manifest.revisions : undefined;
  const content = (
    <>
      <DesignThumbnail
        key={JSON.stringify([session, target.artifact, target.task])}
        session={session}
        target={target}
        library={library}
      />
      <CardCopy title={title} subtitle={t("ready")} />
    </>
  );
  return openDesign ? (
    <button
      className={styles.card}
      type="button"
      onClick={() => openDesign(publishedTarget(target, revisions))}
    >
      {content}
    </button>
  ) : (
    <div className={styles.card}>{content}</div>
  );
}

function CardCopy({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <span className={styles.copy}>
      <bdi className={styles.title}>{title}</bdi>
      <span className={styles.subtitle}>{subtitle}</span>
    </span>
  );
}
