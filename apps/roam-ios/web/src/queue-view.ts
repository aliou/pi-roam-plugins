import type { QueuedMessage } from "./conversation-input.ts";

export function queueView(
  document: Document,
  messages: readonly QueuedMessage[],
  act: (message: QueuedMessage, edit: boolean) => void,
): HTMLElement | undefined {
  if (messages.length === 0) return undefined;
  const queue = document.createElement("section");
  queue.className = "conversation-queue";
  queue.setAttribute("aria-label", "Message queue");
  const steering = (message: QueuedMessage) =>
    message.source === "queued" && message.steering === true;
  for (const message of messages.toSorted(
    (a, b) => Number(steering(b)) - Number(steering(a)),
  )) {
    const row = document.createElement("div");
    row.className = "queue-row";
    const state =
      message.source === "returned"
        ? "returned"
        : steering(message)
          ? "steering"
          : "queued";
    row.dataset.state = state;
    const status = document.createElement("span");
    status.className = `queue-icon queue-${state}`;
    status.setAttribute("aria-hidden", "true");
    const text = document.createElement("div");
    text.className = "queue-text";
    const body = message.text || "Attachment";
    const delivery =
      state === "steering"
        ? "Joins this run"
        : state === "queued"
          ? "After this run"
          : "Returned";
    text.setAttribute("role", "group");
    text.setAttribute("aria-label", delivery);
    const title = document.createElement("span");
    title.textContent = body;
    const detail = document.createElement("small");
    detail.textContent = delivery;
    detail.setAttribute("aria-hidden", "true");
    text.append(title, detail);
    row.append(status, text);
    for (const action of ["Edit", "Remove"] as const) {
      const edit = action === "Edit";
      const button = document.createElement("button");
      button.type = "button";
      button.setAttribute(
        "aria-label",
        `${action} ${state === "steering" ? "steered" : state} message`,
      );
      button.disabled = edit && !message.canEdit;
      const icon = document.createElement("span");
      icon.className = `queue-icon queue-${edit ? "edit" : "remove"}`;
      icon.setAttribute("aria-hidden", "true");
      button.append(icon);
      button.addEventListener("click", () => act(message, edit));
      row.append(button);
    }
    queue.append(row);
  }
  return queue;
}
