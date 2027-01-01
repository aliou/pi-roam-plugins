import type { createHost } from "@earendil-works/chord";
import {
  BACKGROUND_CONTEXT as context,
  withAbortSignal,
} from "@earendil-works/chord/context";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
  boardAction,
  holdBoard,
  mayShareBoard,
  readDocument,
  thingsHere,
} from "./board.ts";
import { boardCanvas } from "./board-canvas.ts";
import type { RoamCommands, RoamEvent } from "./events.ts";
import { applyTheme } from "./theme.ts";

export function boardCommands(
  connected: () => ReturnType<typeof createHost> | undefined,
  origin: () => string,
  send: (event: RoamEvent) => void,
) {
  let showingBoard:
    | {
        controller: AbortController;
        ticket: string;
        hold?: Awaited<ReturnType<typeof holdBoard>>;
        close?: () => void;
      }
    | undefined;
  let boardView: ReturnType<typeof boardCanvas> | undefined;
  function closeBoard() {
    const active = showingBoard;
    showingBoard = undefined;
    active?.controller.abort();
    active?.close?.();
    active?.hold?.held.release();
  }

  const commands: Pick<
    RoamCommands,
    "thingsHere" | "documentText" | "board" | "boardCanvas"
  > = {
    thingsHere: async (workspace) => {
      const client = connected();
      if (!client) throw new Error("Roam is offline");
      return await thingsHere(client, workspace as WorkspaceId, context);
    },
    documentText: async (workspace, id) => {
      const client = connected();
      if (!client) throw new Error("Roam is offline");
      const text = await readDocument(
        client,
        workspace as WorkspaceId,
        id,
        context,
      );
      return text.markdown;
    },
    board: async (command, a, b, c) => {
      if (command === "close") {
        if (showingBoard?.ticket === a) closeBoard();
        return;
      }
      const client = connected();
      if (!client) throw new Error("Roam is offline");
      if (command !== "open") {
        if (showingBoard?.ticket !== a || !showingBoard.hold)
          throw new Error("Board is closed");
        const scoped = withAbortSignal(showingBoard.controller.signal, context);
        return await boardAction(showingBoard.hold, command, b, scoped);
      }
      closeBoard();
      const host = client;
      const controller = new AbortController();
      const board: NonNullable<typeof showingBoard> = { controller, ticket: c };
      showingBoard = board;
      const scoped = withAbortSignal(controller.signal, context);
      const workspace = a as WorkspaceId;
      try {
        const hold = await holdBoard(host, workspace, b, scoped);
        if (showingBoard !== board) {
          hold.held.release();
          return;
        }
        board.hold = hold;
        const watch = await hold.read.items.watch(scoped);
        if (showingBoard !== board) {
          await watch.stop();
          return;
        }
        board.close = () => {
          void watch.stop();
        };
        const canSend = await mayShareBoard(host, workspace, scoped).catch(
          () => false,
        );
        if (showingBoard !== board) return;
        const publish = async () => {
          if (showingBoard === board)
            send({
              type: "board-state",
              detail: board.ticket,
              origin: origin(),
              message: JSON.stringify({
                items: watch.value.rows,
                canDraw: !!hold.draw,
                canSend,
              }),
            });
        };
        watch.start(publish);
        await publish();
      } catch (error) {
        if (showingBoard === board) {
          closeBoard();
          throw error;
        }
      }
    },
    boardCanvas: (command, value, theme) => {
      if (theme) applyTheme(JSON.parse(theme));
      document.documentElement.style.colorScheme = "dark";
      boardView ??= boardCanvas((kind, message) => {
        if (kind === "board-text" || kind === "board-ink")
          send({ type: kind, message });
      });
      if (command === "show") boardView.show(JSON.parse(value));
      if (command === "mode") boardView.mode(value);
      if (command === "region") return JSON.stringify(boardView.region());
    },
  };
  return { closeBoard, commands };
}
