import { defineFacet } from "@earendil-works/pi-roam/v1";
import { Http } from "@earendil-works/pi-roam/v1/server";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { buildsPlugin } from "./plugin.ts";
import { Frame } from "./src/frame.ts";
import { frameDocument } from "./src/web/viewer/frame-document.ts";
export default defineFacet((host, self) => {
  host.serve(Frame, (_params, principal, scope) => {
    const signIns = scope.get(SignIns, {});
    return {
      address: async (_args, ctx) => {
        if (principal?.kind !== "person" || !principal.signIn)
          throw new Error("Sign in to open a 3D scene.");
        const signed = await signIns.urlToken(
          { signIn: principal.signIn, path: buildsPlugin.route("frame") },
          ctx,
        );
        return signed.url;
      },
    };
  });
  self.contribute(Http, {
    csp: { "frame-src": ["'self'"] },
    routes: {
      [`GET ${buildsPlugin.route("frame")}`]: {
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
