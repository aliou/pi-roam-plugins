import { tailscaleIdpPlugin } from "../plugin.ts";

export const messages = tailscaleIdpPlugin.messages({
  en: {
    title: "Tailscale IDP",
    provider: "Tailscale",
    tickRead: "Read",
    tickEdit: "Edit",
    settingsHelp:
      "Create a client in tsidp with this redirect URI, then enter its details. Each person then links their Tailscale account in their own Profile.",
    redirectUri: "Redirect URI",
    copyRedirectUri: "Copy redirect URI",
    issuer: "Issuer",
    clientId: "Client ID",
    clientSecret: "Client secret",
    secretKept: "Unchanged",
    save: "Save",
    discard: "Discard",
    saved: "Saved.",
    badIssuer: "Enter the https address of tsidp.",
    unreachable:
      "Pi's server got no valid answer from this issuer. Check the address and that this machine may reach it.",
    secretNeeded: "Enter the client secret.",
    secretNeededForIssuer: "Enter the client secret for this issuer.",
    notConfigured:
      "Tailscale IDP isn't set up yet. An owner adds it in Global settings.",
    globalOnly: "Add Tailscale IDP in Global: it is for the whole Pi.",
    linkHelp: "Sign in to this Pi from any device where you use Tailscale.",
    link: "Link",
    unlink: "Unlink",
    unlinkTitle: "Unlink this Tailscale account?",
    unlinkText:
      "It no longer signs you in, and browsers signed in with it are signed out.",
    failed: "Tailscale sign-in failed. Go back to Pi and try again.",
    refused: (reason: string) => `Tailscale refused the sign-in: ${reason}`,
    signedOut: "Sign in to Pi before linking a Tailscale account.",
    notLinked: (account: string) =>
      `${account} isn't linked to anyone on this Pi. Sign in another way, then link it in your Profile.`,
    linkedElsewhere: (account: string) =>
      `${account} is already linked to someone else on this Pi.`,
  },
});
