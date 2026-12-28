import { createContext } from "react";

export const SideSlots = createContext<{
  readonly start: HTMLElement | null;
  readonly menu: HTMLElement | null;
  readonly open: boolean;
}>({ start: null, menu: null, open: false });

export const InSideMenu = createContext(false);
