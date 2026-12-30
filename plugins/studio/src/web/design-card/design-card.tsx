import { useMessages } from "@earendil-works/pi-roam/v1/web";
import {
  type ItemCall,
  type ToolCard,
  useSessionSide,
} from "@earendil-works/pi-roam/v1/web/transcript";
import { BuildIcon } from "../pane.tsx";
import { Pane } from "../pane-route.ts";
import styles from "./design-card.module.css";
import { designCardState } from "./design-card-state.ts";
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
  const side = useSessionSide();
  const state = designCardState(call);
  const content = (
    <>
      <span className={styles.icon}>
        <BuildIcon />
      </span>
      <span className={styles.copy}>
        <bdi className={styles.title}>
          {state.kind === "ready" ? state.title : t("title")}
        </bdi>
        <span className={styles.subtitle}>{t(state.kind)}</span>
      </span>
    </>
  );

  if (state.kind === "ready" && side) {
    return (
      <button
        className={styles.card}
        type="button"
        onClick={() => side.open(Pane, state.target)}
      >
        {content}
      </button>
    );
  }
  return (
    <div
      className={styles.card}
      data-state={state.kind}
      role={state.kind === "working" ? "status" : undefined}
    >
      {content}
    </div>
  );
}
