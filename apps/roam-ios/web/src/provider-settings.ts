import type { createHost } from "@earendil-works/chord";
import { withAbortSignal } from "@earendil-works/chord/context";
import {
  type Context,
  checkValue,
  idOf,
  PI_WORKSPACE,
  ThingsList,
  until,
  Workspace,
  withTicks,
} from "@earendil-works/pi-roam/v1";
import {
  AttemptId,
  CredentialSignIn,
  flowOf,
} from "@earendil-works/pi-roam/v1/auth";
import {
  BUILT_IN_PROVIDERS,
  builtInModelProviders,
  COMPATIBLE_APIS,
  COMPATIBLE_NAME,
  CompatibleApi,
  CompatibleKind,
  ModelProvider,
} from "@earendil-works/pi-roam/v1/providers";
import {
  FIRST_DEFAULTS,
  SessionDefaultsKind,
} from "@earendil-works/pi-roam/v1/sessions";
import { modelChoice } from "./model-choice.ts";

type Client = Pick<ReturnType<typeof createHost>, "get">;
const kinds = [...builtInModelProviders(), CompatibleKind];

async function root(client: Client, context: Context) {
  return client.get(Workspace, { workspace: PI_WORKSPACE }, context);
}

async function rows(
  client: Client,
  kind: typeof ModelProvider.name,
  context: Context,
) {
  const held = await client.get(
    ThingsList,
    { workspace: PI_WORKSPACE, kind, from: "here" },
    context,
  );
  try {
    const watch = await held.list.watch(context);
    try {
      return watch.value.rows.filter(
        (row) => row.available && row.letIn && !row.hidden,
      );
    } finally {
      await watch.stop();
    }
  } finally {
    held.release();
  }
}

async function defaults(
  client: Client,
  workspace: typeof PI_WORKSPACE,
  context: Context,
) {
  const list = await rows(client, SessionDefaultsKind.name, context);
  const row = list.at(-1);
  const thing = row && idOf(SessionDefaultsKind, row);
  if (!thing) return null;
  return client.get(
    SessionDefaultsKind.contract,
    { workspace, thing },
    context,
  );
}

export async function writeDefaultModel(
  client: Client,
  json: string,
  context: Context,
) {
  const model = modelChoice(json);
  if (!model) throw new Error("Choose a model.");
  const pi = await root(client, context);
  try {
    const held = await defaults(client, pi.info.value.workspace, context);
    if (!held) {
      const make = withTicks<typeof Workspace, ["make"]>(pi, "make");
      if (!make || !pi.makes?.value.includes(SessionDefaultsKind.name))
        throw new Error("The default model is unavailable.");
      await make.makeThing(
        {
          kind: SessionDefaultsKind.name,
          name: "Session defaults",
          input: { defaults: { ...FIRST_DEFAULTS, model } },
        },
        context,
      );
      return;
    }
    try {
      const edit = withTicks<typeof SessionDefaultsKind.contract, ["edit"]>(
        held,
        "edit",
      );
      if (!edit) throw new Error("You can’t change the default model.");
      await edit.setFields({ model }, context);
    } finally {
      held.release();
    }
  } finally {
    pi.release();
  }
}

export async function readProviderSettings(client: Client, context: Context) {
  const pi = await root(client, context);
  const sign = await client
    .get(CredentialSignIn, {}, context)
    .catch(() => null);
  try {
    const workspace = pi.info.value.workspace;
    const settings = await defaults(client, workspace, context);
    try {
      const read =
        settings &&
        withTicks<typeof SessionDefaultsKind.contract, ["read"]>(
          settings,
          "read",
        );
      const move = withTicks<typeof Workspace, ["move"]>(pi, "move");
      const model = read ? read.defaults.value.model : null;
      const types = kinds.flatMap((kind) => {
        if (!pi.makes?.value.includes(kind.name)) return [];
        const flow = sign?.flows.value.find((row) => row.flow === flowOf(kind));
        if (!flow) return [];
        const label = BUILT_IN_PROVIDERS.find(
          ({ providerType }) => kind.name === `pi.providers.${providerType}`,
        )?.name;
        return [
          {
            id: kind.name,
            name: label ?? COMPATIBLE_NAME,
            compatible: kind.name === CompatibleKind.name,
            key: flow.methods.some((method) => method.method === "api_key"),
            browser: flow.methods.some((method) => method.method === "oauth"),
          },
        ];
      });
      const listed = await rows(client, ModelProvider.name, context);
      const providers = await Promise.all(
        listed.map(async (row) => {
          const path = `/at/w/${encodeURIComponent(workspace)}/t/${encodeURIComponent(row.thing)}/settings`;
          const kind = kinds.find(({ name }) => name === row.kind);
          if (!kind)
            return {
              id: row.thing,
              name: row.name,
              path,
              status: null,
              count: null,
              remove: false,
              key: false,
              browser: false,
              type: row.kind,
            };
          const thing = idOf(kind, row);
          if (!thing)
            return {
              id: row.thing,
              name: row.name,
              path,
              status: null,
              count: null,
              remove: false,
              key: false,
              browser: false,
              type: row.kind,
            };
          const held = await client.get(
            kind.contract,
            { workspace, thing },
            context,
          );
          try {
            const info = held.info.value;
            const manage = !!withTicks<typeof kind.contract, ["manage"]>(
              held,
              "manage",
            );
            const canSignIn = !!withTicks<
              typeof kind.contract,
              ["signIn", "configure"]
            >(held, "signIn", "configure");
            const list = await held.models.watch(context);
            try {
              return {
                id: row.thing,
                name: row.name,
                path,
                status:
                  info.catalog.kind === "failed"
                    ? "Models unavailable"
                    : info.status === "signInAgain"
                      ? "Sign in again"
                      : "Signed in",
                count: list.value.rows.length,
                remove: !!move && !row.fixed && row.places,
                type: row.kind,
                key:
                  info.method === "api_key" &&
                  (canSignIn || (manage && kind.name !== CompatibleKind.name)),
                browser: info.method === "oauth" && manage,
              };
            } finally {
              await list.stop();
            }
          } finally {
            held.release();
          }
        }),
      );
      return {
        providers,
        types,
        protocols: COMPATIBLE_APIS,
        model,
        canChoose: settings
          ? !!withTicks<typeof SessionDefaultsKind.contract, ["edit"]>(
              settings,
              "edit",
            )
          : !!pi.makes?.value.includes(SessionDefaultsKind.name),
      };
    } finally {
      settings?.release();
    }
  } finally {
    sign?.release();
    pi.release();
  }
}

export async function removeProvider(
  client: Client,
  id: string,
  context: Context,
) {
  const pi = await root(client, context);
  try {
    const move = withTicks<typeof Workspace, ["move"]>(pi, "move");
    const list = await rows(client, ModelProvider.name, context);
    const row = list.find(
      (row) =>
        row.thing === id &&
        !row.fixed &&
        row.places &&
        kinds.some((kind) => kind.name === row.kind),
    );
    if (!row || !move) throw new Error("You can’t remove this provider.");
    await move.removeThing({ thing: row.thing }, context);
  } finally {
    pi.release();
  }
}

export async function submitProviderKey(
  client: Client,
  type: string,
  id: string,
  key: string,
  name: string,
  api: string,
  baseUrl: string,
  context: Context,
) {
  try {
    await adoptProviderKey(client, type, id, key, name, api, baseUrl, context);
    return true;
  } catch {
    return false;
  }
}

async function adoptProviderKey(
  client: Client,
  type: string,
  id: string,
  key: string,
  name: string,
  api: string,
  baseUrl: string,
  context: Context,
) {
  const pi = await root(client, context);
  const kind = kinds.find(({ name }) => name === type);
  let clear = key;
  try {
    if (!kind || !clear.trim()) throw new Error();
    const make = withTicks<typeof Workspace, ["make"]>(pi, "make");
    if (!id && (!make || !pi.makes?.value.includes(kind.name)))
      throw new Error();
    if (
      !id &&
      kind.name === CompatibleKind.name &&
      (checkValue(CompatibleApi, api) !== undefined || !baseUrl)
    )
      throw new Error();
    const workspace = pi.info.value.workspace;
    const list = id ? await rows(client, ModelProvider.name, context) : [];
    const row = list.find(
      (entry) => entry.thing === id && entry.kind === kind.name,
    );
    const thing = row && idOf(kind, row);
    const held = thing
      ? await client.get(kind.contract, { workspace, thing }, context)
      : null;
    try {
      const manage =
        held && withTicks<typeof kind.contract, ["manage"]>(held, "manage");
      const configured =
        held &&
        withTicks<typeof kind.contract, ["signIn", "configure"]>(
          held,
          "signIn",
          "configure",
        );
      const revision = configured
        ? configured.config.value.revision
        : undefined;
      if (
        id &&
        ((!configured && (!manage || kind.name === CompatibleKind.name)) ||
          held?.info.value.method !== "api_key")
      )
        throw new Error();
      const sign = await client.get(CredentialSignIn, {}, context);
      const flow = flowOf(kind);
      try {
        if (
          !sign.flows.value.some(
            (entry) =>
              entry.flow === flow &&
              entry.methods.some(({ method }) => method === "api_key"),
          )
        )
          throw new Error();
        const attempt = await sign.start({ flow, method: "api_key" }, context);
        let adopted = false;
        try {
          const waiting = withAbortSignal(AbortSignal.timeout(30_000), context);
          const prompt = await until(
            sign.attempt,
            (state) =>
              state?.attempt === attempt &&
              (state.status !== "working" || !!state.prompt),
            waiting,
          );
          if (prompt?.status !== "working" || prompt.prompt?.type !== "secret")
            throw new Error();
          const answer = sign.answer(
            { prompt: prompt.prompt.prompt, value: clear },
            context,
          );
          clear = "";
          await answer;
          const result = await until(
            sign.attempt,
            (state) =>
              state?.attempt === attempt &&
              (state.status !== "working" ||
                (state.prompt !== null &&
                  state.prompt.prompt !== prompt.prompt?.prompt)),
            waiting,
          );
          if (result?.attempt !== attempt || result.status !== "done")
            throw new Error();
          if (configured && revision !== undefined)
            await configured.signInAt({ attempt, revision }, context);
          else if (manage) await manage.signInAgain({ attempt }, context);
          else if (make) {
            const input =
              kind.name === CompatibleKind.name
                ? { attempt, connection: { api, baseUrl } }
                : { attempt };
            await make.makeThing({ kind: kind.name, name, input }, context);
          }
          adopted = true;
        } finally {
          if (!adopted) await sign.cancel({ attempt }, context).catch(() => {});
        }
      } finally {
        sign.release();
      }
    } finally {
      held?.release();
    }
  } finally {
    clear = "";
    pi.release();
  }
}

export async function providerBrowser(
  client: Client,
  action: string,
  type: string,
  id: string,
  name: string,
  ticket: string,
  callback: string,
  origin: string,
  context: Context,
) {
  const sign = await client.get(CredentialSignIn, {}, context);
  try {
    if (action === "cancel") {
      const current = sign.attempt.value;
      if (current?.attempt === ticket)
        await sign.cancel({ attempt: current.attempt }, context);
      return null;
    }
    const kind = kinds.find(({ name }) => name === type);
    if (!kind) return null;
    const pi = await root(client, context);
    try {
      const make = withTicks<typeof Workspace, ["make"]>(pi, "make");
      const list = id ? await rows(client, ModelProvider.name, context) : [];
      const row = list.find(
        (entry) => entry.thing === id && entry.kind === kind.name,
      );
      const thing = row && idOf(kind, row);
      const workspace = pi.info.value.workspace;
      const held = thing
        ? await client.get(kind.contract, { workspace, thing }, context)
        : null;
      try {
        const manage =
          held && withTicks<typeof kind.contract, ["manage"]>(held, "manage");
        if (
          id
            ? !manage || held?.info.value.method !== "oauth"
            : !make || !pi.makes?.value.includes(kind.name)
        )
          return null;
        const flow = flowOf(kind);
        if (action === "start") {
          const method = sign.flows.value
            .find((row) => row.flow === flow)
            ?.methods.find((row) => row.method === "oauth" && row.browser);
          if (!method || !origin.startsWith("https://")) return null;
          const attempt = await sign.start(
            { flow, method: method.method },
            context,
          );
          let keep = false;
          try {
            const waiting = withAbortSignal(
              AbortSignal.timeout(6_000),
              context,
            );
            const current = await until(
              sign.attempt,
              (state) =>
                state?.attempt === attempt &&
                (state.status !== "working" ||
                  !!state.prompt ||
                  state.notices.some(
                    (notice) => notice.type === "device_code",
                  )),
              waiting,
            );
            if (
              current?.status !== "working" ||
              current.prompt?.type !== "manual_code" ||
              !current.prompt.returnTo
            )
              return null;
            const notice = current.notices.findLast(
              (entry) => entry.type === "auth_url",
            );
            if (
              !notice ||
              !URL.canParse(notice.url) ||
              !URL.canParse(current.prompt.returnTo)
            )
              return null;
            const url = new URL(notice.url);
            const target = new URL(current.prompt.returnTo);
            if (
              target.origin !== origin ||
              url.protocol !== "https:" ||
              url.searchParams.get("redirect_uri") !== target.href
            )
              return null;
            keep = true;
            return {
              kind: "browser" as const,
              attempt,
              url: url.href,
              host: target.hostname,
              path: target.pathname,
            };
          } finally {
            if (!keep) await sign.cancel({ attempt }, context).catch(() => {});
          }
        }
        const current = sign.attempt.value;
        if (
          action !== "finish" ||
          checkValue(AttemptId, ticket) !== undefined ||
          current?.attempt !== ticket ||
          current.flow !== flow ||
          current.status !== "working" ||
          current.prompt?.type !== "manual_code" ||
          !current.prompt.returnTo
        )
          return null;
        const target = new URL(current.prompt.returnTo);
        const result = new URL(callback);
        if (
          result.origin !== origin ||
          result.origin !== target.origin ||
          result.pathname !== target.pathname
        )
          return null;
        await sign.answer(
          { prompt: current.prompt.prompt, value: result.href },
          context,
        );
        const waiting = withAbortSignal(AbortSignal.timeout(30_000), context);
        const completed = await until(
          sign.attempt,
          (state) => state?.attempt === ticket && state.status !== "working",
          waiting,
        );
        if (completed?.attempt !== ticket || completed.status !== "done")
          return null;
        if (manage)
          await manage.signInAgain({ attempt: completed.attempt }, context);
        else if (make)
          await make.makeThing(
            { kind: kind.name, name, input: { attempt: completed.attempt } },
            context,
          );
        return { kind: "done" as const };
      } finally {
        held?.release();
      }
    } finally {
      pi.release();
    }
  } finally {
    sign.release();
  }
}
