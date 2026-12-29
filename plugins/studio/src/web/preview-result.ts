export type PreviewResult<Key, Preview> = {
  valid?: Preview;
  failed?: { inputs: Key; detail: string };
};

export async function compilePreview<Key, Preview>(
  inputs: Key,
  signal: AbortSignal,
  build: () => Promise<Preview>,
  commit: (
    update: (last: PreviewResult<Key, Preview>) => PreviewResult<Key, Preview>,
  ) => void,
) {
  try {
    const valid = await build();
    if (!signal.aborted) commit(() => ({ valid }));
  } catch (error) {
    if (!signal.aborted)
      commit(({ valid }) => ({
        valid,
        failed: { inputs, detail: String(error) },
      }));
  }
}
