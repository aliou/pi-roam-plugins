import {
  Menu,
  UploadFileIcon,
  useMessages,
} from "@earendil-works/pi-roam/v1/web";
import type { ComposerButtonProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { messages } from "../../messages.ts";
import { AddMenu, AddMenuGroup, MenuDetail } from "../components/add-menu.tsx";
import { useParts } from "../parts/use-parts.ts";
import { CommandSources } from "./command-sources.tsx";
import styles from "./plus-menu.module.css";
import { useCommands } from "./use-commands.ts";
import { useComposerActions } from "./use-composer-actions.ts";

export function PlusMenu(props: ComposerButtonProps) {
  const { t } = useMessages(messages);
  const { trigger, attach, pick, insertPicked } = useComposerActions(
    props.insert,
  );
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
      <CommandItems onPick={pick} where={props.where} />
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
  const { commands, sources, report } = useCommands();
  return (
    <>
      <CommandSources onFound={report} sources={sources} where={where} />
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
