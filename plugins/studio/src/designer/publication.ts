import type { publishTool } from "../artifacts.ts";
import type { Revision } from "../contract.ts";

export async function publishReserved(
  publish: () => ReturnType<typeof publishTool.execute>,
  findSaved: () => Promise<Revision | undefined>,
  release: () => Promise<void>,
) {
  try {
    return await publish();
  } catch (error) {
    const saved = await findSaved();
    if (!saved) {
      await release();
      throw error;
    }
    return {
      output: [
        {
          type: "text" as const,
          text: `${JSON.stringify(saved)}\nSaved, but the preview pane could not be opened.`,
        },
      ],
      details: saved,
    };
  }
}
