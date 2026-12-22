/**
 * Copy text with the browser clipboard API. Resolves true on success and
 * false when the platform has no clipboard API or the browser refuses.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
    return false;
  }
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
