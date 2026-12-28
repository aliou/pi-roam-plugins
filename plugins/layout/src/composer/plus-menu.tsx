import {
  Menu,
  UploadFileIcon,
  useMessages,
} from "@earendil-works/pi-roam/v1/web";
import type { ComposerButtonProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { useRef } from "react";
import { useParts } from "../layout-parts.ts";
import { AddMenu, AddMenuGroup, MenuDetail } from "../menu/add-menu.tsx";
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
    <AddMenu
      finalFocus={false}
      label={t("addMenu")}
      name="composer"
      onOpenChangeComplete={insertPicked}
      ref={trigger}
      side="top"
    >
      <Menu.Item icon={<UploadFileIcon />} onClick={attach}>
        {t("addFiles")}
      </Menu.Item>
      <PluginItems {...props} />
      <CommandItems onPick={prefix} where={props.where} />
    </AddMenu>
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
        <AddMenuGroup title={t("commands")}>
          {commands.map(({ key, label, hint, insert }) => (
            <Menu.Item key={key} onClick={() => onPick(insert)}>
              <span className={styles.command}>/{label}</span>
              <MenuDetail>{hint}</MenuDetail>
            </Menu.Item>
          ))}
        </AddMenuGroup>
      )}
    </>
  );
}
