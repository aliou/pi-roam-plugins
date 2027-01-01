import { type createHost, isChordError } from "@earendil-works/chord";
import {
  type Context,
  checkValue,
  MessageSchema,
  obj,
  type SessionId,
  type Static,
} from "@earendil-works/pi-roam/v1";
import type { LocationInput } from "@earendil-works/pi-roam/v1/harness";
import {
  type ChangedFile,
  type ChangedFiles,
  type Comment,
  messages,
  type Stack,
  Vcs,
  type VcsRange,
} from "@earendil-works/pi-roam/v1/vcs";

type Client = Pick<ReturnType<typeof createHost>, "get">;
type Scope = "working" | "branch";

type Unavailable = { kind: "away" | "failed" | "no-repository" };

export type Changes =
  | Unavailable
  | { kind: "no-folder" }
  | ({
      kind: "ready" | "empty";
      stack: Stack;
      range: VcsRange | null;
      comments: Comment[];
      additions: number;
      deletions: number;
    } & ChangedFiles);

export type ChangePatch =
  Unavailable | { kind: "binary" | "large" } | { kind: "patch"; text: string };

const refusal = obj({ message: MessageSchema });
const MAX_DRAW_BYTES = 128 * 1024;
const MAX_DRAW_LINES = 3000;

function isRefusal(value: unknown): value is Static<typeof refusal> {
  return checkValue(refusal, value) === undefined;
}

function unavailable(error: unknown): Unavailable {
  if (!isChordError(error) || !isRefusal(error.details))
    return { kind: "failed" };
  const { message } = error.details;
  if (message.namespace !== messages.message("unreachable").namespace)
    return { kind: "failed" };
  switch (message.key) {
    case "unreachable":
      return { kind: "away" };
    case "noRepository":
      return { kind: "no-repository" };
    default:
      return { kind: "failed" };
  }
}

export function changesReader(
  client: Client,
  session: SessionId,
  context: Context,
) {
  return {
    async read(at: LocationInput | null, scope: Scope): Promise<Changes> {
      if (!at) return { kind: "no-folder" };
      try {
        const review = await client.get(Vcs, { session }, context);
        try {
          const result = await review.stack({ at }, context);
          if (result.kind === "none") return { kind: "no-repository" };
          const { stack } = result;
          const revisions = stack.revisions.filter(
            ({ kind }) => kind === (scope === "working" ? "working" : "commit"),
          );
          const newest = revisions[0];
          const oldest = revisions.at(-1);
          const range =
            newest && oldest
              ? { from: oldest.revision, to: newest.revision }
              : null;
          const changed = range
            ? await review.files({ at, range }, context)
            : { files: [], folders: [], cut: false };
          const comments = await review.list({}, context);
          return {
            ...changed,
            kind:
              changed.files.length || changed.folders.length
                ? "ready"
                : "empty",
            stack,
            range,
            comments: comments.filter(
              ({ anchor }) =>
                anchor.machine === at.machine && anchor.root === stack.root,
            ),
            additions: changed.files.reduce(
              (sum, file) => sum + file.additions,
              0,
            ),
            deletions: changed.files.reduce(
              (sum, file) => sum + file.deletions,
              0,
            ),
          };
        } finally {
          review.release();
        }
      } catch (error) {
        return unavailable(error);
      }
    },
    async folder(
      at: LocationInput,
      range: VcsRange,
      folder: string,
    ): Promise<ChangedFiles | Unavailable> {
      try {
        const review = await client.get(Vcs, { session }, context);
        try {
          return await review.files({ at, range, folder }, context);
        } finally {
          review.release();
        }
      } catch (error) {
        return unavailable(error);
      }
    },
    async patch(
      at: LocationInput,
      range: VcsRange,
      file: ChangedFile,
    ): Promise<ChangePatch> {
      if (file.binary) return { kind: "binary" };
      try {
        const review = await client.get(Vcs, { session }, context);
        try {
          const { text, cut } = await review.patch(
            { at, range, path: file.path, previous: file.previous },
            context,
          );
          if (
            cut ||
            text.length > MAX_DRAW_BYTES ||
            new TextEncoder().encode(text).length > MAX_DRAW_BYTES ||
            text.split("\n", MAX_DRAW_LINES + 1).length > MAX_DRAW_LINES
          ) {
            return { kind: "large" };
          }
          return { kind: "patch", text };
        } finally {
          review.release();
        }
      } catch (error) {
        return unavailable(error);
      }
    },
  };
}
