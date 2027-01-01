import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { AutoAwesomeIcon, thingPage } from "@earendil-works/pi-roam/v1/web";
import { mentionType } from "@earendil-works/pi-roam/v1/web/mentions";
import { composerPart } from "@earendil-works/pi-roam/v1/web/transcript";
import { hintsPlugin } from "./plugin.ts";
import {
  COMPLETION_FILE_READ,
  HintsKind,
  SkillHintMention,
} from "./src/contract.ts";
import { messages } from "./src/messages.ts";
import { HintsMake, HintsSettings } from "./src/web/hints-settings.tsx";
import { SkillChip } from "./src/web/skill-chip.tsx";
import { openSkill } from "./src/web/skill-open.ts";
import { SkillSource } from "./src/web/skill-source.tsx";
import { SKILL_TRIGGER } from "./src/web/skill-trigger.ts";

export default defineFacet((_host, self) => {
  thingPage(self, HintsKind, {
    title: messages.message("kindTitle"),
    icon: AutoAwesomeIcon,
    views: [],
    configuration: true,
    make: { component: HintsMake },
    settings: { component: HintsSettings, read: COMPLETION_FILE_READ },
    hiddenLine: messages.message("hiddenLine"),
  });
  mentionType(self, SkillHintMention, {
    title: messages.message("skillsTitle"),
    icon: AutoAwesomeIcon,
    source: SkillSource,
    chip: SkillChip,
    open: openSkill,
    describe: () => messages.message("skillMention"),
  });
  composerPart(self, {
    slot: "suggestions",
    part: hintsPlugin.id("skills"),
    trigger: SKILL_TRIGGER,
    completes: { kind: "mentions", types: [SkillHintMention.name] },
  });
  self.contribute(Translations, messages.translations);
});
