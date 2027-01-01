import { type Device, MyDevices } from "@aliou/pi-roam-push/contract";
import type { createHost } from "@earendil-works/chord";
import {
  BACKGROUND_CONTEXT,
  withAbortSignal,
} from "@earendil-works/chord/context";

type Client = Pick<ReturnType<typeof createHost>, "get">;
export type PushPreferences = Pick<Device, "level" | "events" | "previews">;
export type PushRegistration = Pick<
  Device,
  "name" | "topic" | "environment"
> & {
  token: string;
  source: string;
};
export type PushState = {
  served: boolean;
  configured: boolean;
  device: (PushPreferences & Pick<Device, "name">) | null;
};

export function watchPush(
  client: Client,
  device: string,
  publish: (state: PushState) => void,
) {
  const abort = new AbortController();
  const context = withAbortSignal(abort.signal, BACKGROUND_CONTEXT);
  const unavailable = { served: false, configured: false, device: null };
  let previous = "";
  let leaving = false;
  let registrationTail = Promise.resolve();
  let current: Awaited<ReturnType<typeof load>> | undefined;
  function report(state: PushState) {
    const signature = JSON.stringify(state);
    if (signature === previous) return;
    previous = signature;
    publish(state);
  }
  const load = () => client.get(MyDevices, {}, context);
  report(unavailable);
  void (async () => {
    const held = await load();
    const watches: { stop: () => Promise<unknown> }[] = [];
    const refresh = async () => {
      if (abort.signal.aborted) return;
      const row = held.devices.value.rows.find((row) => row.device === device);
      report({
        served: true,
        configured: held.configured.value,
        device: row
          ? {
              level: row.level,
              events: row.events,
              previews: row.previews,
              name: row.name,
            }
          : null,
      });
    };
    try {
      const configured = await held.configured.watch(context);
      watches.push(configured);
      const devices = await held.devices.watch(context);
      watches.push(devices);
      if (abort.signal.aborted) throw new Error();
      current = held;
      configured.start(refresh);
      devices.start(refresh);
      await refresh();
      await new Promise<void>((resolve) => {
        if (abort.signal.aborted) resolve();
        else
          abort.signal.addEventListener("abort", () => resolve(), {
            once: true,
          });
      });
    } finally {
      current = undefined;
      await Promise.allSettled(watches.map((watch) => watch.stop()));
      held.release();
    }
  })().catch(() => {
    if (!abort.signal.aborted) report(unavailable);
  });

  async function run<T>(
    action: (held: Awaited<ReturnType<typeof load>>) => Promise<T>,
  ) {
    try {
      if (!current || !device || abort.signal.aborted) throw new Error();
      return await action(current);
    } catch {
      throw new Error("Could not complete the notification request.");
    }
  }

  return {
    stop() {
      abort.abort();
      report(unavailable);
    },
    register: async (registration: PushRegistration) => {
      if (leaving) throw new Error("Notification registration is closed.");
      const request = registrationTail.then(() =>
        run((held) => held.register({ ...registration, device }, context)),
      );
      registrationTail = request.then(
        () => undefined,
        () => undefined,
      );
      return request;
    },
    setPreferences: (preferences: PushPreferences) =>
      run((held) => held.setPreferences({ ...preferences, device }, context)),
    unregister: async () => {
      leaving = true;
      await registrationTail;
      return run((held) => held.unregister({ device }, context));
    },
    test: () => run((held) => held.test({ device }, context)),
  };
}
