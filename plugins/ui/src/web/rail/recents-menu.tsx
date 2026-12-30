import { IconButton } from "@earendil-works/elanor-react";
import {
  ArrowBackIcon,
  CheckIcon,
  ChevronRightIcon,
  Menu,
  useMessages,
  usePopup,
} from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { messages } from "../../messages.ts";
import type { Hosts } from "./hosts.ts";
import {
  type ActivityChoice,
  DEFAULT_CHOICES,
  effectiveChoices,
  filterActive,
  type GroupChoice,
  type RecentsChoices,
  type SortChoice,
  type StatusChoice,
} from "./recents-choices.ts";
import styles from "./recents-menu.module.css";
import { useHosts } from "./use-hosts.ts";
import { useRecentsChoices } from "./use-recents-choices.ts";

type Page = "main" | "status" | "activity" | "machine" | "groupBy" | "sortBy";

const STATUS_KEYS = {
  all: "statusAll",
  failed: "statusFailed",
  idle: "statusIdle",
  stopped: "statusStopped",
  unread: "statusUnread",
  working: "statusWorking",
} as const satisfies Record<StatusChoice, string>;

const ACTIVITY_KEYS = {
  all: "activityAll",
  day1: "activityDay1",
  day3: "activityDay3",
  day7: "activityDay7",
} as const satisfies Record<ActivityChoice, string>;

const GROUP_KEYS = {
  none: "groupNone",
  date: "groupDate",
  machine: "groupMachine",
  state: "groupState",
} as const satisfies Record<GroupChoice, string>;

const SORT_KEYS = {
  touchedAt: "sortActivity",
  madeAt: "sortCreated",
  name: "sortName",
} as const satisfies Record<SortChoice, string>;

export function RecentsMenu() {
  const { t } = useMessages(messages);
  const hosts = useHosts();
  const [choices, setChoices] = useRecentsChoices();
  const popup = usePopup();
  const [page, setPage] = useState<Page>("main");
  useEffect(() => {
    if (!popup.open) setPage("main");
  }, [popup.open]);
  const effective = effectiveChoices(choices, hosts?.machines ?? []);
  return (
    <Menu.Root popup={popup}>
      <Menu.Trigger
        render={
          <IconButton
            aria-label={t("filterRecents")}
            className={styles.trigger}
            data-active={filterActive(effective) ? "" : undefined}
            data-ad-recents-filter=""
            density="compact"
            hierarchy="tertiary"
            title={t("filterRecents")}
          />
        }
      >
        <svg
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeWidth="1.5"
          viewBox="0 0 16 16"
        >
          <path d="M2.5 4.5h11M2.5 8h7.5M2.5 11.5h4" />
        </svg>
        {filterActive(effective) ? (
          <span aria-hidden="true" className={styles.dot} />
        ) : null}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={4}>
          <Menu.Popup className={styles.menu} data-ad-recents-menu="">
            <PageFocus key={page}>
              {page === "status" ? (
                <Choices
                  chosen={effective.status}
                  onBack={() => setPage("main")}
                  onPick={(status) => {
                    setChoices({ ...choices, status });
                    setPage("main");
                  }}
                  options={[
                    { key: "all", label: t("statusAll") },
                    { key: "unread", label: t("statusUnread") },
                    { key: "working", label: t("statusWorking") },
                    { key: "failed", label: t("statusFailed") },
                    { key: "stopped", label: t("statusStopped") },
                    { key: "idle", label: t("statusIdle") },
                  ]}
                  title={t("status")}
                />
              ) : page === "activity" ? (
                <Choices
                  chosen={effective.activity}
                  onBack={() => setPage("main")}
                  onPick={(activity) => {
                    setChoices({ ...choices, activity });
                    setPage("main");
                  }}
                  options={[
                    { key: "day1", label: t("activityDay1") },
                    { key: "day3", label: t("activityDay3") },
                    { key: "day7", label: t("activityDay7") },
                    { key: "all", label: t("activityAll") },
                  ]}
                  title={t("lastActivity")}
                />
              ) : page === "machine" ? (
                <Choices
                  chosen={effective.machine ?? "all"}
                  onBack={() => setPage("main")}
                  onPick={(machine) => {
                    setChoices({
                      ...choices,
                      machine: machine === "all" ? null : machine,
                    });
                    setPage("main");
                  }}
                  options={[
                    { key: "all", label: t("machineAll") },
                    ...(hosts?.machines.map(({ machine, name }) => ({
                      key: machine,
                      label: name,
                    })) ?? []),
                  ]}
                  title={t("machine")}
                />
              ) : page === "groupBy" ? (
                <Choices
                  chosen={effective.groupBy}
                  onBack={() => setPage("main")}
                  onPick={(groupBy) => {
                    setChoices({ ...choices, groupBy });
                    setPage("main");
                  }}
                  options={[
                    { key: "none", label: t("groupNone") },
                    { key: "date", label: t("groupDate") },
                    ...(hosts === undefined
                      ? []
                      : [
                          { key: "machine" as const, label: t("groupMachine") },
                        ]),
                    { key: "state", label: t("groupState") },
                  ]}
                  title={t("groupBy")}
                />
              ) : page === "sortBy" ? (
                <Choices
                  chosen={effective.sortBy}
                  onBack={() => setPage("main")}
                  onPick={(sortBy) => {
                    setChoices({ ...choices, sortBy });
                    setPage("main");
                  }}
                  options={[
                    { key: "touchedAt", label: t("sortActivity") },
                    { key: "madeAt", label: t("sortCreated") },
                    { key: "name", label: t("sortName") },
                  ]}
                  title={t("sortBy")}
                />
              ) : (
                <MainPage
                  choices={effective}
                  hosts={hosts}
                  onOpen={setPage}
                  onReset={() => setChoices(DEFAULT_CHOICES)}
                />
              )}
            </PageFocus>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

function MainPage({
  choices,
  hosts,
  onOpen,
  onReset,
}: {
  readonly choices: RecentsChoices;
  readonly hosts: Hosts | undefined;
  readonly onOpen: (page: Page) => void;
  readonly onReset: () => void;
}) {
  const { t } = useMessages(messages);
  const machine =
    hosts?.machines.find(({ machine }) => machine === choices.machine)?.name ??
    t("machineAll");
  const row = (label: string, value: string, open: Page) => (
    <Menu.Item
      closeOnClick={false}
      endAdornment={<ChevronRightIcon />}
      onClick={() => onOpen(open)}
    >
      <span className={styles.setting}>
        {label}
        <span className={styles.value}>{value}</span>
      </span>
    </Menu.Item>
  );
  return (
    <>
      {row(t("status"), t(STATUS_KEYS[choices.status]), "status")}
      {row(t("lastActivity"), t(ACTIVITY_KEYS[choices.activity]), "activity")}
      {hosts === undefined ? null : row(t("machine"), machine, "machine")}
      <Menu.Separator />
      {row(t("groupBy"), t(GROUP_KEYS[choices.groupBy]), "groupBy")}
      {row(t("sortBy"), t(SORT_KEYS[choices.sortBy]), "sortBy")}
      {differs(choices) ? (
        <>
          <Menu.Separator />
          <Menu.Item closeOnClick={false} onClick={onReset}>
            {t("reset")}
          </Menu.Item>
        </>
      ) : null}
    </>
  );
}

function differs(choices: RecentsChoices): boolean {
  return (
    choices.status !== DEFAULT_CHOICES.status ||
    choices.activity !== DEFAULT_CHOICES.activity ||
    choices.machine !== DEFAULT_CHOICES.machine ||
    choices.groupBy !== DEFAULT_CHOICES.groupBy ||
    choices.sortBy !== DEFAULT_CHOICES.sortBy
  );
}

function Choices<K extends string>({
  chosen,
  onBack,
  onPick,
  options,
  title,
}: {
  readonly chosen: K;
  readonly onBack: () => void;
  readonly onPick: (key: K) => void;
  readonly options: readonly { readonly key: K; readonly label: string }[];
  readonly title: string;
}) {
  return (
    <>
      <Menu.Item closeOnClick={false} icon={<ArrowBackIcon />} onClick={onBack}>
        {title}
      </Menu.Item>
      <Menu.Separator />
      {options.map(({ key, label }) => (
        <Menu.Item
          closeOnClick={false}
          icon={key === chosen ? <CheckIcon /> : <span />}
          key={key}
          onClick={() => onPick(key)}
        >
          {label}
        </Menu.Item>
      ))}
    </>
  );
}

function PageFocus({ children }: { readonly children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>("[role='menuitem']")?.focus();
  }, []);
  return <div ref={ref}>{children}</div>;
}
