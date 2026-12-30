import { studioPlugin } from "../../../plugin.ts";

export const messages = studioPlugin.messages(
  {
    en: {
      title: "3D design",
      stepTitle: "Studio design",
      steps: (place: "first" | "later") =>
        place === "first" ? "Design steps" : "design steps",
      ready: "Studio · 3D design",
      previewUnavailable: "Preview unavailable",
      working: "Designing in Studio…",
      notPublished: "No design was published.",
      unavailable: "This design is unavailable.",
      failed: "Studio couldn't finish the design.",
      interrupted: "Design interrupted",
      cancelled: "Design cancelled",
    },
  },
  "design-card",
);
