export function requireElement<T extends HTMLElement = HTMLElement>(
  document: Document,
  id: string,
): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Element ${id} is missing`);
  return element as T;
}
