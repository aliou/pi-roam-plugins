import { hintsPlugin } from "../plugin.ts";

export const messages = hintsPlugin.messages({
  en: {
    kindTitle: "Hints",
    tickRead: "Read where skills come from",
    tickEdit: "Change where skills come from",
    hiddenLine: "Disabled here: no ? skill hints here and below.",
    settingsNote:
      "Skills offered with ? come from the coding agent's completion file on the machine the session works on.",
    completionFile: "Completion file",
    completionFileLine: (fallback: string) =>
      `A path on each machine; ~ is its home folder. Empty: ${fallback}.`,
    defaultFile: (fallback: string) => `Default: ${fallback}`,
    save: "Save",
    saved: "Saved.",
    skillsTitle: "Skills",
    skillMention: "skill",
    unavailable: "This conversation's agent can't read this skill here.",
    notRead: "The agent couldn't read this skill.",
    completionJson: "The completion file is not valid JSON.",
    completionRoots: "skillsRoots must be an array of { path, label } objects.",
    completionPinned: "pinned must be an array of skill folder paths.",
    completionTooLarge: "The completion file is too large to read.",
  },
});
