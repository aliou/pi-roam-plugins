import { Chip } from "@earendil-works/elanor-react";
import { AutoAwesomeIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { ChipProps } from "@earendil-works/pi-roam/v1/web/mentions";
import { SkillHintMention, type SkillSubject } from "../contract.ts";
import { messages } from "../messages.ts";
export function SkillChip({
  subject,
  label,
  place,
  outcome,
  WithTooltip,
}: ChipProps<SkillSubject>) {
  const { t } = useMessages(messages);
  const warning =
    outcome === "unavailable"
      ? t(place === "composer" ? "unavailable" : "notRead")
      : outcome === "failed"
        ? t("notRead")
        : undefined;
  const tooltip =
    warning ??
    (subject.description === "" ? t("skillMention") : subject.description);
  return (
    <WithTooltip
      render={
        <Chip.Root
          data-chip-kind="mention"
          data-mention-type={SkillHintMention.name}
          data-mention-unavailable={warning === undefined ? undefined : ""}
          density="compact"
          semantic={warning === undefined ? undefined : "warning"}
          variant="soft"
        />
      }
      tooltip={tooltip}
    >
      <Chip.Icon>
        <AutoAwesomeIcon />
      </Chip.Icon>
      <Chip.Label>{`@${label}`}</Chip.Label>
    </WithTooltip>
  );
}
