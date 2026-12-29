export function createPartSelection(notify: (id: string | null) => void) {
  let id = "";

  function select(next: string) {
    if (next === id) return;
    id = next;
    notify(id || null);
  }

  return {
    get id() {
      return id;
    },
    select,
    retain(parts: { has(id: string): boolean }) {
      if (!parts.has(id)) select("");
    },
  };
}
