import type { createHost } from "@earendil-works/chord";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/chord/context";
import { MyPreferences } from "@earendil-works/pi-roam/v1/preferences";
import { resolveTheme, type ShellTheme, themeKeys } from "./theme.ts";

export function watchTheme(
  client: Pick<ReturnType<typeof createHost>, "get">,
  update: (theme: ShellTheme) => void,
) {
  const keys = [themeKeys.dark, themeKeys.light, themeKeys.appearance];
  const load = async (key: string) => {
    const hold = await client.get(MyPreferences, { key }, context);
    await hold.current.watch(context);
    return hold;
  };
  const holds = Promise.all(
    keys.map((key) => load(key).catch(() => undefined)),
  );
  let refresh = () => {};
  void holds.then(([dark, light, appearance]) => {
    let previous = "";
    refresh = () => {
      const current = [dark, light, appearance].map(
        (hold) => hold?.current.value,
      );
      const signature = JSON.stringify(current);
      if (signature === previous) return;
      previous = signature;
      update(resolveTheme(...current));
    };
    refresh();
  });
  return {
    refresh: () => refresh(),
    set: async (key: string, value: string) => {
      const available = await holds;
      const hold = available[keys.indexOf(key)];
      if (!hold?.current.value.version)
        throw new Error("Preference unavailable");
      await hold.set({ version: hold.current.value.version, value }, context);
      refresh();
    },
  };
}
