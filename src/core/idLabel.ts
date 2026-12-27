/**
 * Turn a data id (`north_thicket`, `lanternPostsLit`) into spaced lowercase
 * words for on-screen labels; the id itself stays unchanged in data and saves.
 */
export function spacedIdLabel(id: string): string {
  return id
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** Standalone map label: same spaced words, with the first letter capitalised. */
export function capitalisedIdLabel(id: string): string {
  const text = spacedIdLabel(id);
  return text.length === 0
    ? text
    : text.charAt(0).toUpperCase() + text.slice(1);
}
