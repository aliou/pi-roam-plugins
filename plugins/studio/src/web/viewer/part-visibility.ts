export function createPartVisibility() {
  const hidden = new Set<string>();
  let isolated = "";

  function state(id: string, inLayer: boolean) {
    const allowed = isolated ? isolated === id : inLayer;
    const visible = allowed && !hidden.has(id);
    return { allowed, visible, isolated: isolated === id };
  }

  return {
    state,
    get isolation() {
      return isolated;
    },
    get hasHidden() {
      return hidden.size > 0;
    },
    toggle(id: string, inLayer: boolean) {
      if (!state(id, inLayer).allowed) return;
      if (!hidden.delete(id)) hidden.add(id);
    },
    isolate(id: string, inLayer: boolean) {
      if (!inLayer || hidden.has(id)) return false;
      isolated = id;
      return true;
    },
    exitIsolation() {
      isolated = "";
    },
    showAll() {
      hidden.clear();
    },
    retain(parts: ReadonlyMap<string, unknown>) {
      if (!parts.has(isolated)) isolated = "";
      for (const id of hidden) if (!parts.has(id)) hidden.delete(id);
    },
    canIsolate(id: string, inLayer: boolean) {
      return isolated !== id && inLayer && !hidden.has(id);
    },
  };
}
