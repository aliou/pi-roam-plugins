import { bool } from "@earendil-works/pi-roam/v1";
import { usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { Section, type SectionProps } from "../components/section.tsx";
import { layoutWeb } from "../web-plugin.ts";

const Folded = layoutWeb.pageSlot("section-folded", {
  initial: false,
  stored: { version: 1, schema: bool() },
});

export function RailSection(props: Omit<SectionProps, "folded" | "onFold">) {
  const [folded, setFolded] = usePageSlot(Folded, props.name);
  return <Section {...props} folded={folded} onFold={setFolded} />;
}
