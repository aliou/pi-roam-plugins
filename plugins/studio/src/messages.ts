import { studioPlugin } from "../plugin.ts";
import { maxParameterEdits } from "./contract.ts";
export const messages = studioPlugin.messages({
  en: {
    title: "Studio",
    loading: "Loading design…",
    missing: "Design unavailable",
    history: "Version",
    download: "Download source",
    latest: "Latest",
    parameters: "Parameters",
    apply: "Apply",
    applyHint: "Save these settings as a separate version.",
    readOnlyRevision: "Past version · read-only. Switch to Latest to edit.",
    tooManyEdits: `Apply accepts up to ${maxParameterEdits} changes. Restore some fields to their published values or use Reset.`,
    saving: "Saving version…",
    saveFailed:
      "Could not save this version. Check the latest version and try again.",
    reset: "Reset",
    compiling: "Updating preview…",
    previewReady: "Model built",
    previewUnsaved: "Model built · not saved",
    previewFailed: "Could not build the preview.",
    showingLastValid: "Showing the last valid model.",
    retry: "Retry preview",
    step: "STEP",
    stl: "All parts STL",
    partStl: "Part STL",
    stlPlacement:
      "STL uses assembled positions and ignores viewer filters and explode.",
    projectSource: "Project source",
    exports: "Downloads",
    downloadFailed: "Could not prepare the download.",
  },
});
