import { IconButton } from "@earendil-works/elanor-react";
import {
  AddIcon,
  Menu,
  UploadFileIcon,
  useMessages,
} from "@earendil-works/pi-roam/v1/web";
import type { ComposerButtonProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { useRef } from "react";
import { useParts } from "../layout-parts.ts";
import { messages } from "../messages.ts";
import { useCommands } from "./commands.tsx";
import styles from "./plus-menu.module.css";
import { useQueueOnModEnter } from "./queue-key.ts";

function fieldOf(element: Element | null): Element | null {
  return element?.closest("[data-composer-field]") ?? null;
}

function moveCaretToStart(field: Element | null): void {
  const text = field?.querySelector<HTMLElement>("[data-message]");
  if (text === null || text === undefined) return;
  text.focus();
  getSelection()?.collapse(text, 0);
}

export function PlusMenu(props: ComposerButtonProps) {
  const { t } = useMessages(messages);
  const trigger = useRef<HTMLButtonElement>(null);
  const attach = () =>
    fieldOf(trigger.current)
      ?.querySelector<HTMLElement>("[data-composer-attach]")
      ?.click();
  const picked = useRef<string>(undefined);
  useQueueOnModEnter(trigger);
  const prefix = (command: string) => {
    picked.current = command;
  };
  const insertPicked = (open: boolean) => {
    const command = picked.current;
    if (open || command === undefined) return;
    picked.current = undefined;
    moveCaretToStart(fieldOf(trigger.current));
    requestAnimationFrame(() => props.insert(command));
  };
  return (
    <Menu.Root onOpenChangeComplete={insertPicked}>
      <Menu.Trigger
        render={
          <IconButton
            aria-label={t("addMenu")}
            data-ad-plus=""
            hierarchy="tertiary"
            ref={trigger}
          />
        }
      >
        <AddIcon />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="start" side="top" sideOffset={8}>
          <Menu.Popup
            className={styles.menu}
            data-ad-plus-menu=""
            finalFocus={false}
          >
            <Menu.Item icon={<UploadFileIcon />} onClick={attach}>
              {t("addFiles")}
            </Menu.Item>
            <PluginItems {...props} />
            <CommandItems onPick={prefix} where={props.where} />
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

function PluginItems(props: ComposerButtonProps) {
  return useParts("composer-menu").map(({ part, component: Part }) => (
    <Part key={part} {...props} />
  ));
}

function CommandItems({
  where,
  onPick,
}: {
  readonly where: ComposerButtonProps["where"];
  readonly onPick: (command: string) => void;
}) {
  const { t } = useMessages(messages);
  const { commands, search } = useCommands(where);
  return (
    <>
      {search}
      {commands.length === 0 ? null : (
        <Menu.Group>
          <Menu.GroupLabel className={styles.group}>
            {t("commands")}
          </Menu.GroupLabel>
          {commands.map(({ key, label, hint, insert }) => (
            <Menu.Item key={key} onClick={() => onPick(insert)}>
              <span className={styles.command}>/{label}</span>
              <span className={styles.hint}>{hint}</span>
            </Menu.Item>
          ))}
        </Menu.Group>
      )}
    </>
  );
}
