import { defineFacet } from "@earendil-works/pi-roam/v1";
import { Http } from "@earendil-works/pi-roam/v1/server";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { studioPlugin } from "./plugin.ts";
import { cadScript } from "./src/cad-route.generated.ts";
import { cadBundle } from "./src/cad-runtime.generated.ts";
import { CadWorkerUrl } from "./src/cad-worker-url.ts";
import { Frame } from "./src/frame.ts";
import { frameDocument } from "./src/web/viewer/frame-document.ts";
export default defineFacet((host, self) => {
  const cadPath = studioPlugin.route(cadScript);
  host.serve(CadWorkerUrl, (_params, principal, scope) => {
    const signIns = scope.get(SignIns, {});
    return {
      address: async (_args, ctx) => {
        if (principal?.kind !== "person" || !principal.signIn)
          throw new Error("Sign in to compile a CAD project.");
        const signed = await signIns.urlToken(
          { signIn: principal.signIn, path: cadPath },
          ctx,
        );
        return signed.url;
      },
    };
  });
  host.serve(Frame, (_params, principal, scope) => {
    const signIns = scope.get(SignIns, {});
    return {
      address: async (_args, ctx) => {
        if (principal?.kind !== "person" || !principal.signIn)
          throw new Error("Sign in to open a 3D scene.");
        const signed = await signIns.urlToken(
          { signIn: principal.signIn, path: studioPlugin.route("frame") },
          ctx,
        );
        return signed.url;
      },
    };
  });
  self.contribute(Http, {
    csp: { "frame-src": ["'self'"], "worker-src": ["'self'"] },
    routes: {
      [`GET ${cadPath}`]: {
        handler: async () => ({
          kind: "html" as const,
          body: cadBundle,
          headers: {
            "Content-Type": "text/javascript; charset=utf-8",
            "Content-Security-Policy":
              "default-src 'none'; script-src 'wasm-unsafe-eval'",
            "Cache-Control": "no-store",
          },
        }),
      },
      [`GET ${studioPlugin.route("frame")}`]: {
        handler: async (request) => ({
          kind: "html" as const,
          body: frameDocument(),
          headers: {
            "Content-Security-Policy": `sandbox allow-scripts; frame-ancestors 'self' ${request.framer ?? ""}`,
            "Cache-Control": "no-store",
          },
        }),
      },
    },
  });
});
