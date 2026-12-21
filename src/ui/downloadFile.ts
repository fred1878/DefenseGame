/** JSON type for a downloaded save blob. */
const SAVE_MIME = "application/json";

/**
 * Start a browser download of a save blob. Does nothing when the platform has
 * no Blob URL support. Never throws, so a failed download cannot trap the
 * panel that offered it.
 */
export function downloadSaveFile(filename: string, raw: string): void {
  if (typeof document === "undefined" || typeof URL === "undefined") return;
  if (typeof URL.createObjectURL !== "function") return;
  const url = URL.createObjectURL(new Blob([raw], { type: SAVE_MIME }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  // Firefox needs the link in the document to start the download; revoke the
  // blob URL on a later task so the download can read it first.
  document.body?.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
