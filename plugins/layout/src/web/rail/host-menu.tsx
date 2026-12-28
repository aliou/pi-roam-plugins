import { IconButton } from "@earendil-works/elanor-react";
import {
  CheckIcon,
  ComputerIcon,
  Menu,
  useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { messages } from "../../messages.ts";
import { useHosts } from "./use-hosts.ts";

export function HostMenu() {
  const { t } = useMessages(messages);
  const hosts = useHosts();
  if (hosts === undefined) return null;
  const { machines, choice, choose } = hosts;
  const only = machines.find(({ machine }) => machine === choice.only);
  const label = only === undefined ? t("allHosts") : only.name;
  const checked = (on: boolean) => (on ? <CheckIcon /> : <span />);
  return (
    <Menu.Root>
      <Menu.Trigger
        render={
          <IconButton
            aria-label={label}
            data-ad-hosts={choice.only ?? ""}
            density="compact"
            hierarchy="tertiary"
            title={label}
          />
        }
      >
        <ComputerIcon />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={4}>
          <Menu.Popup data-ad-hosts-menu="">
            <Menu.Item
              icon={checked(only === undefined)}
              onClick={() => choose({ ...choice, only: null })}
            >
              {t("allHosts")}
            </Menu.Item>
            {machines.map(({ machine, name }) => (
              <Menu.Item
                icon={checked(machine === choice.only)}
                key={machine}
                onClick={() => choose({ ...choice, only: machine })}
              >
                {name}
              </Menu.Item>
            ))}
            <Menu.Separator />
            <Menu.Item
              icon={checked(choice.grouped)}
              onClick={() => choose({ ...choice, grouped: !choice.grouped })}
            >
              {t("groupByHost")}
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
