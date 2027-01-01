import { pushPlugin } from "../plugin.ts";

export const messages = pushPlugin.messages({
  en: {
    title: "Push Notifications",
    read: "Read push settings",
    edit: "Edit push settings",
    help: "Enter an APNs key, then register your iPhone in the app.",
    team: "Team ID",
    keyId: "Key ID",
    key: "APNs private key (.p8)",
    set: "Key stored",
    save: "Save",
    test: "Send test notification",
    sent: "Test notification submitted.",
    testFailed:
      "Test notification was not sent. Check the key and device registration.",
  },
});
