import type { HttpResponse } from "@earendil-works/pi-roam/v1/server";

export function answer(value: Readonly<Record<string, string>>): HttpResponse {
  return { kind: "json", value };
}

export function refuse(error: string, status = 403): HttpResponse {
  return { kind: "json", status, value: { error } };
}
