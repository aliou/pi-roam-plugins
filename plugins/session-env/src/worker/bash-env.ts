import type {
  Agent,
  ExecutionEnv,
  Wrap,
} from "@earendil-works/pi-roam/v1/worker";

function withSessionEnv(
  env: ExecutionEnv,
  vars: Record<string, string>,
): ExecutionEnv {
  const wrapped: ExecutionEnv = Object.create(env);
  wrapped.exec = (command, options, context) =>
    env.exec(
      command,
      { ...options, env: { ...options?.env, ...vars } },
      context,
    );
  return wrapped;
}

export function sessionEnvWrap(
  session: string,
): Extract<Wrap, { kind: "tool" }> {
  return {
    kind: "tool",
    tool: "bash",
    wrap: (tool) => ({
      ...tool,
      execute: async (args, api, context) => {
        const agent = await api.agent(context);
        const vars: Record<string, string> = {
          ROAM_SESSION_ID: session,
          ROAM_REASONING_LEVEL: agent.thinkingLevel,
        };
        if (agent.model) {
          vars.ROAM_PROVIDER_ID = agent.model.provider;
          vars.ROAM_PROVIDER_NAME =
            api.models.getProvider(agent.model.provider)?.name ??
            agent.model.provider;
          vars.ROAM_MODEL = agent.model.modelId;
        }
        return tool.execute(
          args,
          { ...api, env: api.env && withSessionEnv(api.env, vars) },
          context,
        );
      },
    }),
  };
}
