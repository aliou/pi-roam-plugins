import { IconButton } from "@earendil-works/elanor-react";
import { AddIcon, Menu } from "@earendil-works/pi-roam/v1/web";
import type { ComponentProps, ReactNode, Ref } from "react";
import styles from "./add-menu.module.css";

type AddMenuProps = Pick<
  ComponentProps<typeof Menu.Root>,
  "onOpenChangeComplete"
> &
  Pick<ComponentProps<typeof Menu.Positioner>, "side"> &
  Pick<ComponentProps<typeof Menu.Popup>, "finalFocus"> & {
    readonly name: string;
    readonly label: string;
    readonly dot?: boolean;
    readonly children: ReactNode;
    readonly ref?: Ref<HTMLButtonElement>;
  };

export function AddMenu({
  name,
  label,
  dot = false,
  side,
  finalFocus,
  onOpenChangeComplete,
  children,
  ref,
}: AddMenuProps) {
  return (
    <Menu.Root onOpenChangeComplete={onOpenChangeComplete}>
      <Menu.Trigger
        render={
          <IconButton
            aria-label={label}
            data-ad-plus={name}
            hierarchy="tertiary"
            ref={ref}
          />
        }
      >
        <AddIcon />
        {dot ? (
          <span aria-hidden="true" className={styles.dot} data-ad-plus-dot="" />
        ) : null}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="start" side={side} sideOffset={8}>
          <Menu.Popup
            className={styles.menu}
            data-ad-plus-menu={name}
            finalFocus={finalFocus}
          >
            {children}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

export function AddMenuGroup({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}) {
  return (
    <Menu.Group className={styles.group}>
      <Menu.GroupLabel className={styles.title}>{title}</Menu.GroupLabel>
      {children}
    </Menu.Group>
  );
}

export function MenuDetail({ children }: { readonly children: ReactNode }) {
  return <span className={styles.detail}>{children}</span>;
}
