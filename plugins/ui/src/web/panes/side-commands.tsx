import { int } from "@earendil-works/pi-roam/v1";
import { rankLabel } from "@earendil-works/pi-roam/v1/mentions";
import {
  CheckIcon,
  type Command,
  type CommandResult,
  useCommand,
  useNarrowViewport,
} from "@earendil-works/pi-roam/v1/web";
import {
  CommandGroup,
  CommandItem,
  useCommandMenuQuery,
} from "@earendil-works/pi-roam/v1/web/commands";
import {
  messages,
  type Pane,
  type PaneId,
  type PaneLayoutProps,
} from "@earendil-works/pi-roam/v1/web/layout";
import { type RefObject, useLayoutEffect, useRef } from "react";
import type { Arrangement } from "./arrangement.ts";

const FocusLeft: Command = {
  id: "pi.layout.focus-left",
  title: messages.message("focusLeft"),
};
const FocusRight: Command = {
  id: "pi.layout.focus-right",
  title: messages.message("focusRight"),
};
const PreviousTab: Command = {
  id: "pi.layout.previous-tab",
  title: messages.message("previousTab"),
};
const NextTab: Command = {
  id: "pi.layout.next-tab",
  title: messages.message("nextTab"),
};
const GoToTab: Command<number> = {
  id: "pi.layout.tab",
  title: messages.message("goToTab"),
  args: int({ min: 1, max: 9 }),
};
const ClosePane: Command = {
  id: "pi.layout.close",
  title: messages.message("closePane"),
};

export function useSideCommands(
  root: RefObject<HTMLDivElement | null>,
  props: PaneLayoutProps,
  arrangement: Arrangement<Pane> | undefined,
  open: boolean,
): {
  readonly show: (pane: PaneId) => void;
  readonly close: (panes: readonly PaneId[]) => void;
} {
  const narrow = useNarrowViewport();
  const pending = useRef<PaneId | "focused" | undefined>(undefined);
  useLayoutEffect(() => {
    const pane =
      pending.current === "focused" ? props.focused : pending.current;
    if (pane === undefined || pane !== props.focused) return;
    const body = bodyOf(root.current, pane);
    if (body === undefined) return;
    body.focus({ preventScroll: true });
    if (document.activeElement === body) pending.current = undefined;
  });
  const available = !narrow && arrangement !== undefined;
  const main = arrangement?.main;
  const views = arrangement?.views ?? [];
  const shown = arrangement?.shown;
  const focused = views.find(({ pane }) => pane === props.focused);
  const focus = (pane: PaneId | undefined) =>
    pane === undefined
      ? undefined
      : () => {
          props.onFocus(pane, { by: "press" });
          pending.current = pane;
        };
  useCommand(FocusLeft, available && open ? focus(main?.pane) : undefined);
  useCommand(FocusRight, available && open ? focus(shown?.pane) : undefined);
  const show = (pane: PaneId) => {
    props.onChange({ kind: "activate", pane });
    props.onFocus(pane, { by: "tab" });
    pending.current = pane;
  };
  const step = (by: -1 | 1) =>
    !available || views.length < 2 || shown === undefined
      ? undefined
      : () => {
          const at =
            focused === undefined
              ? views.indexOf(shown)
              : views.indexOf(focused);
          const next = views[(at + by + views.length) % views.length];
          if (next !== undefined) show(next.pane);
        };
  useCommand(PreviousTab, step(-1));
  useCommand(NextTab, step(1));
  useCommand(
    GoToTab,
    !available || views.length === 0
      ? undefined
      : (args): CommandResult => {
          if (args === undefined)
            return {
              page: (
                <SideTabsPage show={show} shown={shown?.pane} views={views} />
              ),
            };
          const view = views[args - 1];
          if (view !== undefined) show(view.pane);
        },
  );
  const close = (panes: readonly PaneId[]) => {
    props.onClose(panes);
    if (props.focused !== undefined && panes.includes(props.focused))
      pending.current = "focused";
  };
  useCommand(
    ClosePane,
    !available || focused?.closable !== true
      ? undefined
      : () => close([focused.pane]),
  );
  return { show, close };
}

function SideTabsPage({
  views,
  shown,
  show,
}: {
  readonly views: readonly Pane[];
  readonly shown: PaneId | undefined;
  readonly show: (pane: PaneId) => void;
}) {
  const query = useCommandMenuQuery();
  return (
    <CommandGroup title={messages.message("tabs")}>
      {views
        .filter(({ title }) => rankLabel(query, title) > 0)
        .map((view) => (
          <CommandItem
            icon={view.pane === shown ? CheckIcon : undefined}
            key={view.pane}
            onPick={() => show(view.pane)}
            title={view.title}
          />
        ))}
    </CommandGroup>
  );
}

export function useFocusFollows(
  root: RefObject<HTMLDivElement | null>,
  focused: PaneId | undefined,
): void {
  const followed = useRef(focused);
  useLayoutEffect(() => {
    const element = root.current;
    if (
      focused === followed.current ||
      focused === undefined ||
      element === null
    )
      return;
    const body = bodyOf(element, focused);
    if (body === undefined) return;
    followed.current = focused;
    const at = document.activeElement;
    const previous = at?.closest("[data-pane-body]");
    if (
      at === null ||
      at === document.body ||
      (previous != null && previous !== body && element.contains(previous))
    )
      body.focus({ preventScroll: true });
  });
}

function bodyOf(
  root: HTMLDivElement | null,
  pane: PaneId,
): HTMLElement | undefined {
  if (root === null) return undefined;
  return [...root.querySelectorAll<HTMLElement>("[data-pane-body]")].find(
    (body) => body.dataset.paneBody === pane,
  );
}
