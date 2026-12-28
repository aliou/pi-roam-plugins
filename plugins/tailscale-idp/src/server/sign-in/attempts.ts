import type { PersonId } from "@earendil-works/pi-roam/v1";
import { hashToken, newToken } from "@earendil-works/pi-roam/v1/server";
import type { Authorization } from "../oidc.ts";

const ATTEMPT_MS = 5 * 60_000;
const ATTEMPTS_MAX = 500;

type Attempt = {
  readonly authorization: Authorization;
  readonly linkTo: PersonId | undefined;
};

export class Attempts {
  readonly #kept = new Map<string, Attempt & { readonly expiresAt: number }>();

  add(attempt: Attempt): string {
    const now = Date.now();
    for (const [key, { expiresAt }] of this.#kept) {
      if (expiresAt > now && this.#kept.size < ATTEMPTS_MAX) break;
      this.#kept.delete(key);
    }
    const handle = newToken();
    this.#kept.set(hashToken(handle), {
      ...attempt,
      expiresAt: now + ATTEMPT_MS,
    });
    return handle;
  }

  take(handle: string): Attempt | undefined {
    const key = hashToken(handle);
    const attempt = this.#kept.get(key);
    this.#kept.delete(key);
    return attempt !== undefined && attempt.expiresAt > Date.now()
      ? attempt
      : undefined;
  }
}
