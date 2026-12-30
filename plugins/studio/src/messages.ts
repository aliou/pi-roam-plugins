import { studioPlugin } from "../plugin.ts";
import { maxParameterEdits } from "./contract.ts";
export const messages = studioPlugin.messages({
  en: {
    title: "Studio",
    loading: "Loading design…",
    missing: "Design unavailable",
    history: "Version history",
    versionHistory: (version: number) => `Version history · v${version}`,
    closeHistory: "Close version history",
    currentVersion: (version: number) => `v${version} · Current`,
    changesSince: (version: number) => `Changes from v${version}`,
    changesUnavailable: "Changes unavailable",
    compareVersion: (version: number) => `Compare with v${version}`,
    exitComparison: "Exit comparison",
    loadingComparison: "Preparing comparison…",
    comparisonFailed: "Could not compare these versions.",
    noSourceChanges: "No source changes",
    sourceChanged: "Design source changed",
    entryChanged: (entry: string) => `Entry changed to ${entry}`,
    added: "Added",
    changed: "Changed",
    removed: "Removed",
    fileChange: (status: string, file: string) => `${status}: ${file}`,
    filesChanged: (count: number) =>
      count === 1 ? "1 file changed" : `${count} files changed`,
    parameterChanges: (count: number) =>
      count === 1 ? "1 parameter" : `${count} parameters`,
    parameterDelta: (
      label: string,
      before: number,
      after: number,
      unit: string,
    ) => `${label}: ${before} → ${after} ${unit}`,
    sceneSource: "Scene source (.js)",
    plateSpec: "Plate specification",
    plateStl: "Plate STL",
    change: "Change",
    draftChangeInChat: "Draft a change in chat",
    changeNotDrafted:
      "Could not add the request. Your chat draft is unchanged.",
    changeDuplicateTitle:
      "Same title on multiple designs. Specify which one in chat.",
    changeDuplicatePart:
      "Same name on multiple parts. Specify which one in chat.",
    changeMissingPart:
      "Selected part not in the saved design. Select a saved part or clear the selection.",
    changeBase: (title: string, version: number) =>
      `Revise the latest saved version of ${JSON.stringify(title)} in Studio. I’m viewing v${version}. If the design title is ambiguous or v${version} is no longer current, ask me before revising.`,
    changePart: (name: string) =>
      ` Change only the selected part ${JSON.stringify(name)}. If that name is missing or not unique in the saved design, ask me instead.`,
    changeSavedOnly: " Use the saved parameters, not the unsaved preview.",
    describeChange: "Requested change: ",
    parameters: "Parameters",
    closeParameters: "Close parameters",
    apply: "Apply",
    applyHint: "Save these settings as a separate version.",
    viewOnly: "View only",
    backToEditing: "Back to editing",
    tooManyEdits: `Apply accepts up to ${maxParameterEdits} changes. Restore some fields to their published values or use Reset.`,
    saving: "Saving version…",
    saveFailed:
      "Could not save this version. Check the latest version and try again.",
    saveFailedShort: "Save failed",
    reset: "Reset",
    compiling: "Updating preview…",
    previewUnsaved: "Unsaved preview",
    invalidDraft: "Check parameters",
    previewFailed: "Could not build the preview.",
    showingLastValid: "Showing the last valid model.",
    lastValidPreview: "Last valid preview",
    retry: "Retry preview",
    step: "STEP",
    stl: "All parts STL",
    partStl: "Part STL",
    stlPlacement:
      "STL uses assembled positions and ignores viewer filters and explode.",
    projectSource: "Project source",
    exports: "Export",
    downloadFailed: "Could not prepare the download.",
  },
});
