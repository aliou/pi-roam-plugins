import { ErrorLine, NotAvailable } from "@earendil-works/pi-roam/v1/web";

export type NotReadyAnswer =
  | { readonly kind: "loading" | "unavailable" }
  | { readonly kind: "failed"; readonly error: string };

export function NotReady({ answer }: { readonly answer: NotReadyAnswer }) {
  switch (answer.kind) {
    case "loading":
      return null;
    case "unavailable":
      return <NotAvailable />;
    case "failed":
      return <ErrorLine text={answer.error} />;
  }
}
