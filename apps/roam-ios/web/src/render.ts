import type { SessionId } from "@earendil-works/pi-roam/v1";
import createDOMPurify from "dompurify";
import { marked } from "marked";
import type { TranscriptEntry } from "./transcript.ts";

export class TranscriptView {
  private readonly window: Window;
  private readonly expanded = new Map<string, boolean>();
  private readonly sanitize: ReturnType<typeof createDOMPurify>;
  private readonly element: HTMLElement;
  private readonly onScroll: (atBottom: boolean) => void;
  private readonly onMessageAction: (
    action: "copy" | "quote",
    text: string,
  ) => void;
  private readonly onSteps?: (
    title: string,
    detail: string,
    entries: readonly TranscriptEntry[],
  ) => void;
  private readonly onSessionMention?: (session: SessionId) => void;
  private readonly onFileMention?: (
    file: { machine: string; path: string },
    label: string,
  ) => void;
  private lastAtBottom = true;
  private following = true;
  private readonly resize?: ResizeObserver;
  private disposed = false;
  private clock?: number;
  private workingSince?: number;

  constructor(
    element: HTMLElement,
    onScroll: (atBottom: boolean) => void,
    onMessageAction: (
      action: "copy" | "quote",
      text: string,
    ) => void = () => {},
    onSteps?: (
      title: string,
      detail: string,
      entries: readonly TranscriptEntry[],
    ) => void,
    onSessionMention?: (session: SessionId) => void,
    onFileMention?: (
      file: { machine: string; path: string },
      label: string,
    ) => void,
  ) {
    this.element = element;
    this.onSessionMention = onSessionMention;
    this.onFileMention = onFileMention;
    this.onScroll = onScroll;
    this.onMessageAction = onMessageAction;
    this.onSteps = onSteps;
    const window = element.ownerDocument.defaultView;
    if (!window) throw new Error("The transcript needs a browser window");
    this.window = window;
    this.sanitize = createDOMPurify(window);
    window.addEventListener("scroll", this.handleScroll, { passive: true });
    window.addEventListener("resize", this.layout);
    window.visualViewport?.addEventListener("resize", this.layout);
    if (window.ResizeObserver) {
      this.resize = new window.ResizeObserver(this.layout);
      this.resize.observe(element);
    }
  }

  isAtBottom(): boolean {
    const root = this.element.ownerDocument.scrollingElement;
    if (!root) return true;
    return root.scrollTop + root.clientHeight >= root.scrollHeight - 80;
  }

  scrollToBottom(): void {
    this.following = true;
    this.layout();
  }

  startAtEnd(following = true): void {
    this.following = following;
  }

  private readonly layout = (): void => {
    if (this.disposed) return;
    const root = this.element.ownerDocument.scrollingElement;
    if (this.following && root) root.scrollTop = root.scrollHeight;
    this.reportScroll();
  };

  private scrollToNode(node: Element): void {
    this.following = false;
    node.scrollIntoView({ block: "center", behavior: "instant" });
    this.reportScroll();
  }

  scrollToMessage(message: string): void {
    const node =
      this.element.ownerDocument.getElementById(`message-${message}`) ??
      [
        ...this.element.querySelectorAll<HTMLElement>("[data-run-entries]"),
      ].find((run) => run.dataset.runEntries?.split(" ").includes(message));
    if (!node) throw new Error("This message is no longer available.");
    this.scrollToNode(node);
  }

  scrollToEntry(entry: string): boolean {
    const node = [...this.element.children].find(({ id }) =>
      id.startsWith(`message-${entry}-`),
    );
    if (!node) return false;
    this.scrollToNode(node);
    return true;
  }

  private detail = 2;
  private lastRender?: Parameters<TranscriptView["render"]>;

  setDetail(value: number): void {
    if (value === this.detail || ![1, 2, 3, 4].includes(value)) return;
    this.detail = value;
    if (this.lastRender) this.render(...this.lastRender);
  }

  render(
    entries: readonly TranscriptEntry[],
    working = false,
    footer?: HTMLElement,
    failure?: string,
  ): void {
    if (this.disposed) return;
    this.lastRender = [entries, working, footer, failure];
    if (this.detail === 1) {
      entries = entries.map((entry) =>
        entry.runNote ? { ...entry, role: "reasoning", title: "Note" } : entry,
      );
    }
    this.window.clearInterval(this.clock);
    this.workingSince = working ? (this.workingSince ?? Date.now()) : undefined;
    const root = this.element.ownerDocument.scrollingElement;
    const offset = root?.scrollTop ?? 0;
    this.element.replaceChildren();
    if (entries.length === 0 && !footer && !failure && !working) {
      this.renderEmpty();
      this.layout();
      return;
    }
    const lastUser = entries.findLastIndex(({ role }) => role === "user");
    const lastActivity = entries.findLastIndex(
      ({ role }) => role === "tool" || role === "reasoning",
    );
    let index = 0;
    while (index < entries.length) {
      const entry = entries[index];
      if (!entry) break;
      if (entry.role === "tool" || entry.role === "reasoning") {
        let end = index + 1;
        while (
          entries[end]?.role === "tool" ||
          entries[end]?.role === "reasoning"
        )
          end++;
        const activity = entries.slice(index, end);
        const running =
          working && lastActivity > lastUser && end - 1 === lastActivity;
        const failed =
          !working && end - 1 === lastActivity && lastActivity > lastUser
            ? failure
            : undefined;
        if (this.detail === 4) {
          for (const [at, step] of activity.entries()) {
            const last = at === activity.length - 1;
            this.element.append(
              step.role === "reasoning"
                ? this.renderThought(step, true)
                : this.renderActivity(
                    [step],
                    last && running,
                    last ? failed : undefined,
                  ),
            );
          }
          if (activity.at(-1)?.role === "reasoning" && (running || failed)) {
            this.element.append(this.renderActivity([], running, failed));
          }
        } else if (this.detail === 3) {
          let tools: TranscriptEntry[] = [];
          for (const step of activity) {
            if (step.role === "tool") {
              tools.push(step);
              continue;
            }
            if (tools.length)
              this.element.append(this.renderActivity(tools, false));
            tools = [];
            this.element.append(this.renderThought(step, false));
          }
          if (tools.length || running || failed)
            this.element.append(this.renderActivity(tools, running, failed));
        } else {
          this.element.append(this.renderActivity(activity, running, failed));
        }
        index = end;
        continue;
      }
      this.element.append(this.renderMessage(entry));
      index++;
    }
    if (failure && lastActivity <= lastUser) {
      const state = this.element.ownerDocument.createElement("p");
      state.className = "run-line";
      state.dataset.state = failure === "aborted" ? "stopped" : "failed";
      const title = this.element.ownerDocument.createElement("span");
      title.className = "run-title";
      title.textContent = failure === "aborted" ? "Stopped" : "Run failed";
      state.append(title);
      this.element.append(state);
    }
    if (working && lastActivity <= lastUser)
      this.element.append(this.renderActivity([], true));
    if (footer) this.element.append(footer);
    if (!this.following && root) root.scrollTop = offset;
    this.layout();
  }

  dispose(): void {
    this.disposed = true;
    this.window.clearInterval(this.clock);
    this.window.removeEventListener("scroll", this.handleScroll);
    this.window.removeEventListener("resize", this.layout);
    this.window.visualViewport?.removeEventListener("resize", this.layout);
    this.resize?.disconnect();
  }

  private readonly handleScroll = (): void => {
    this.following = this.isAtBottom();
    this.reportScroll();
  };

  private reportScroll(): void {
    const atBottom = this.isAtBottom();
    if (atBottom === this.lastAtBottom) return;
    this.lastAtBottom = atBottom;
    this.onScroll(atBottom);
  }

  private renderEmpty(): void {
    const empty = this.element.ownerDocument.createElement("section");
    empty.className = "empty";
    const icon = this.element.ownerDocument.createElement("div");
    icon.className = "empty-symbol";
    icon.textContent = "+";
    const title = this.element.ownerDocument.createElement("h1");
    title.textContent = "A fresh start";
    const description = this.element.ownerDocument.createElement("p");
    description.textContent =
      "Ask a question, give your agent a task, or pick up an existing session.";
    empty.append(icon, title, description);
    this.element.append(empty);
  }

  private renderMessage(entry: TranscriptEntry): HTMLElement {
    const container = this.element.ownerDocument.createElement("section");
    container.className = `message ${entry.role}`;
    container.id = `message-${entry.id}`;
    const text = this.element.ownerDocument.createElement("div");
    text.className = "text";
    if (entry.review) {
      text.style.whiteSpace = "pre-wrap";
      text.textContent = entry.text;
    } else if (entry.mentions?.length) {
      let offset = 0;
      for (const mention of entry.mentions) {
        text.append(entry.text.slice(offset, mention.at));
        const session = mention.session;
        const file = mention.file;
        if (
          (session && this.onSessionMention) ||
          (file && this.onFileMention)
        ) {
          const link = text.ownerDocument.createElement("a");
          link.href = "#";
          link.className = "session-mention";
          link.textContent = entry.text.slice(mention.at, mention.end);
          link.setAttribute(
            "aria-label",
            `Open ${file ? "file" : "session"}: ${mention.label}`,
          );
          link.addEventListener("click", (event) => {
            event.preventDefault();
            if (this.window.getSelection()?.isCollapsed === false) return;
            if (session) this.onSessionMention?.(session);
            if (file) this.onFileMention?.(file, mention.label);
          });
          text.append(link);
        } else {
          text.append(entry.text.slice(mention.at, mention.end));
        }
        offset = mention.end;
      }
      text.append(entry.text.slice(offset));
    } else {
      text.innerHTML = this.sanitize.sanitize(
        marked.parse(entry.text, { async: false, gfm: true, breaks: true }),
      );
    }
    const showActions = () => {
      const current = this.element.querySelector(".message-actions");
      if (current?.previousElementSibling === text) {
        current.remove();
        return;
      }
      current?.remove();
      const toolbar = this.element.ownerDocument.createElement("div");
      toolbar.className = "message-actions";
      const plain = text.textContent || "";
      for (const action of ["copy", "quote"] as const) {
        const button = this.element.ownerDocument.createElement("button");
        button.setAttribute("aria-label", action === "copy" ? "Copy" : "Quote");
        const icon = this.element.ownerDocument.createElement("span");
        icon.className = `action-icon action-icon-${action}`;
        icon.setAttribute("aria-hidden", "true");
        button.prepend(icon);
        button.addEventListener("click", () => {
          this.onMessageAction(action, plain);
          toolbar.remove();
        });
        toolbar.append(button);
      }
      if (entry.timestamp !== undefined) {
        const time = this.element.ownerDocument.createElement("time");
        time.textContent = new Date(entry.timestamp).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        });
        toolbar.append(time);
      }
      container.append(toolbar);
    };
    text.tabIndex = 0;
    text.setAttribute("aria-description", "Activate for message actions");
    text.addEventListener("click", (event) => {
      if (
        (event.target as Element).closest("a") ||
        this.window.getSelection()?.toString()
      )
        return;
      showActions();
    });
    text.addEventListener("keydown", (event) => {
      if (event.target !== text || (event.key !== "Enter" && event.key !== " "))
        return;
      event.preventDefault();
      showActions();
    });
    container.append(text);
    return container;
  }

  private renderThought(entry: TranscriptEntry, open: boolean): HTMLElement {
    const document = this.element.ownerDocument;
    const thought = document.createElement("details");
    thought.className = "transcript-thought";
    thought.open = open;
    const label = document.createElement("summary");
    label.textContent = entry.title ?? "Thought";
    const text = document.createElement("div");
    text.textContent = entry.text;
    thought.append(label, text);
    return thought;
  }

  private renderActivity(
    entries: readonly TranscriptEntry[],
    working: boolean,
    failure?: string,
  ): HTMLElement {
    const document = this.element.ownerDocument;
    const run = document.createElement("div");
    run.dataset.runEntries = entries.map(({ id }) => id).join(" ");
    const line = document.createElement("button");
    line.className = "run-line";
    const running = entries.findLast((entry) => entry.status === "Running");
    const stopped = failure === "aborted";
    const failed = !stopped && (failure || entries.at(-1)?.status === "Error");
    const tools = entries.filter((entry) => entry.role === "tool");
    const title = document.createElement("span");
    title.className = "run-title";
    title.textContent =
      (stopped ? "Stopped" : entries[0]?.runLabel) ??
      (working && running
        ? `Running ${running.title ?? "tool"}`
        : working
          ? "Working"
          : failed
            ? "Run failed"
            : tools.length === 1
              ? (tools[0]?.title ?? "Used a tool")
              : tools.length
                ? `Used ${tools.length} tools`
                : "Thought");
    const times = entries.flatMap(({ timestamp, endedAt }) =>
      [timestamp, endedAt].filter((value) => value !== undefined),
    );
    const meta = document.createElement("span");
    meta.className = "run-meta";
    const start = times.length
      ? Math.min(...times)
      : (this.workingSince ?? Date.now());
    const tick = () => {
      const end = working
        ? Date.now()
        : times.length
          ? Math.max(...times)
          : start;
      const seconds = Math.max(0, Math.floor((end - start) / 1000));
      const duration =
        seconds >= 60
          ? `${Math.floor(seconds / 60)}m ${seconds % 60}s`
          : `${seconds}s`;
      meta.textContent =
        entries[0]?.runDetail ??
        `${entries.length} ${entries.length === 1 ? "step" : "steps"} · ${duration}`;
    };
    tick();
    if (working && !entries[0]?.runDetail)
      this.clock = this.window.setInterval(tick, 1000);
    const arrow = document.createElement("span");
    arrow.setAttribute("aria-hidden", "true");
    arrow.className = "run-chevron";
    line.append(title, meta, arrow);
    line.dataset.state = working
      ? "working"
      : stopped
        ? "stopped"
        : failed
          ? "failed"
          : "idle";
    if (this.onSteps) {
      const open = this.onSteps;
      line.addEventListener("click", () =>
        open(title.textContent ?? "Run steps", meta.textContent ?? "", entries),
      );
      run.append(line);
      return run;
    }
    const sheet = document.createElement("dialog");
    sheet.className = "steps-sheet";
    const heading = document.createElement("header");
    const close = document.createElement("button");
    close.setAttribute("aria-label", "Close steps");
    close.textContent = "×";
    close.addEventListener("click", () => sheet.close());
    const summary = document.createElement("div");
    const summaryTitle = document.createElement("strong");
    summaryTitle.textContent = title.textContent;
    const summaryMeta = document.createElement("small");
    summaryMeta.textContent = meta.textContent;
    summary.append(summaryTitle, summaryMeta);
    heading.append(close, summary);
    sheet.append(heading);
    sheet.setAttribute("aria-label", "Run steps");
    for (const entry of entries) {
      const details = this.element.ownerDocument.createElement("details");
      details.dataset.activity = entry.id;
      details.open = this.expanded.get(entry.id) ?? false;
      const summary = this.element.ownerDocument.createElement("summary");
      const title = this.element.ownerDocument.createElement("span");
      title.className = "activity-title";
      title.textContent = entry.title ?? "Activity";
      const status = this.element.ownerDocument.createElement("span");
      status.className = `status ${entry.status === "Error" ? "error" : ""}`;
      status.textContent =
        entry.role === "reasoning" ? "Thought" : (entry.status ?? "");
      summary.append(title, status);
      const text = this.element.ownerDocument.createElement("div");
      text.className = "activity-detail";
      text.textContent = entry.text;
      details.append(summary, text);
      details.addEventListener("toggle", () =>
        this.expanded.set(entry.id, details.open),
      );
      sheet.append(details);
    }
    line.addEventListener("click", () => sheet.showModal());
    run.append(line, sheet);
    return run;
  }
}
