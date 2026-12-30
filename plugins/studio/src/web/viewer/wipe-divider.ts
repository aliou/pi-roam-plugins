export function createWipeDivider(redraw: () => void) {
  const overlay = document.getElementById("cad-wipe");
  const handle = document.getElementById("wipe-divider");
  const earlier = document.getElementById("wipe-earlier");
  const selected = document.getElementById("wipe-selected");
  if (!overlay || !handle || !earlier || !selected)
    throw new Error("Missing comparison divider.");

  let fraction = 0.5;
  let drag: { id: number; x: number; fraction: number } | undefined;
  const position = (next: number) => {
    fraction = Math.min(1, Math.max(0, next));
    overlay.style.setProperty("--wipe-split", `${fraction * 100}%`);
    handle.setAttribute("aria-valuenow", String(Math.round(fraction * 100)));
  };

  handle.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    handle.focus({ preventScroll: true });
    drag = { id: event.pointerId, x: event.clientX, fraction };
    handle.setPointerCapture(event.pointerId);
  });
  handle.addEventListener("pointermove", (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    const width = overlay.getBoundingClientRect().width;
    if (!width) return;
    position(drag.fraction + (event.clientX - drag.x) / width);
    redraw();
  });
  handle.addEventListener("lostpointercapture", () => {
    drag = undefined;
  });
  handle.onkeydown = (event) => {
    switch (event.key) {
      case "ArrowLeft":
      case "ArrowDown":
        position(fraction - 0.05);
        break;
      case "ArrowRight":
      case "ArrowUp":
        position(fraction + 0.05);
        break;
      case "Home":
        position(0);
        break;
      case "End":
        position(1);
        break;
      default:
        return;
    }
    event.preventDefault();
    redraw();
  };

  return {
    get fraction() {
      return fraction;
    },
    show(left: number, right: number) {
      earlier.textContent = `v${left}`;
      selected.textContent = `v${right}`;
      handle.setAttribute(
        "aria-label",
        `Version comparison divider: v${left} left, v${right} right`,
      );
      position(0.5);
      overlay.hidden = false;
    },
    hide() {
      if (drag && handle.hasPointerCapture(drag.id))
        handle.releasePointerCapture(drag.id);
      drag = undefined;
      overlay.hidden = true;
    },
  };
}
