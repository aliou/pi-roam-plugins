import createDOMPurify from "dompurify";
import { marked } from "marked";
import type { TranscriptEntry } from "./transcript.ts";

export class TranscriptView {
  private readonly window: Window;
  private readonly expanded = new Map<string, boolean>();
  private readonly sanitize: ReturnType<typeof createDOMPurify>;
  private readonly element: HTMLElement;
  private readonly onScroll: (atBottom: boolean) => void;
  private lastAtBottom = true;
  private disposed = false;

  constructor(element: HTMLElement, onScroll: (atBottom: boolean) => void) {
    this.element = element;
    this.onScroll = onScroll;
    const window = element.ownerDocument.defaultView;
    if (!window) throw new Error("The transcript needs a browser window");
    this.window = window;
    this.sanitize = createDOMPurify(window);
    window.addEventListener("scroll", this.handleScroll, { passive: true });
  }

  isAtBottom(): boolean {
    return (
      this.window.scrollY + this.window.innerHeight >=
      this.element.ownerDocument.body.scrollHeight - 80
    );
  }

  scrollToBottom(): void {
    this.window.scrollTo({
      top: this.element.ownerDocument.body.scrollHeight,
      behavior: "smooth",
    });
  }

  scrollToMessage(message: string): void {
    this.element.ownerDocument
      .getElementById(`message-${message}`)
      ?.scrollIntoView({
        block: "center",
        behavior: "smooth",
      });
  }

  render(entries: readonly TranscriptEntry[]): void {
    if (this.disposed) return;
    const follow = this.isAtBottom();
    this.element.replaceChildren();
    if (entries.length === 0) {
      this.renderEmpty();
      return;
    }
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
        this.element.append(this.renderActivity(entries.slice(index, end)));
        index = end;
        continue;
      }
      this.element.append(this.renderMessage(entry));
      index++;
    }
    if (follow)
      this.window.requestAnimationFrame(() => {
        if (!this.disposed) this.scrollToBottom();
      });
  }

  dispose(): void {
    this.disposed = true;
    this.window.removeEventListener("scroll", this.handleScroll);
  }

  private readonly handleScroll = (): void => {
    const atBottom = this.isAtBottom();
    if (atBottom === this.lastAtBottom) return;
    this.lastAtBottom = atBottom;
    this.onScroll(atBottom);
  };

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
    const label = this.element.ownerDocument.createElement("div");
    label.className = "role";
    label.textContent = entry.role === "user" ? "You" : "Roam";
    const text = this.element.ownerDocument.createElement("div");
    text.className = "text";
    text.innerHTML = this.sanitize.sanitize(
      marked.parse(entry.text, { async: false, gfm: true, breaks: true }),
    );
    container.append(label, text);
    return container;
  }

  private renderActivity(entries: readonly TranscriptEntry[]): HTMLElement {
    const group = this.element.ownerDocument.createElement("section");
    group.className = "activity";
    if (entries.length > 1) {
      const heading = this.element.ownerDocument.createElement("div");
      heading.className = "activity-heading";
      heading.textContent = entries.every((entry) => entry.role === "reasoning")
        ? "Reasoning"
        : `Activity · ${entries.length}`;
      group.append(heading);
    }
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
      group.append(details);
    }
    return group;
  }
}
