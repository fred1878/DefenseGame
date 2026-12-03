import type Phaser from "phaser";
import { GAME } from "../../config";
import {
  normalizePageName,
  SPELL_BAR_PAGE_NAME_MAX,
} from "../../content/spellBarPages";

export type PageNameInputRect = {
  /** Centre and size of the tab being renamed, in game coords (540×1200). */
  x: number;
  y: number;
  width: number;
  height: number;
};

/** Canvas placement of the tab, in CSS pixels. */
type CanvasFrame = {
  left: number;
  top: number;
  width: number;
};

export type PageNameInputOptions = {
  rect: PageNameInputRect;
  initial: string;
  onSubmit(name: string): void;
  onCancel(): void;
};

/** Where the input sits over the canvas (FIT scaling maps game px to CSS px). */
export function pageNameInputFrame(
  rect: PageNameInputRect,
  canvas: CanvasFrame | null,
): { left: number; top: number; width: number; height: number } {
  const scale = canvas && canvas.width > 0 ? canvas.width / GAME.width : 1;
  const left = (canvas?.left ?? 0) + (rect.x - rect.width / 2) * scale;
  const top = (canvas?.top ?? 0) + (rect.y - rect.height / 2) * scale;
  return {
    left,
    top,
    width: rect.width * scale,
    height: rect.height * scale,
  };
}

/**
 * Inline rename for a loadout page tab. A real `<input>` sits over the tab so
 * desktop gets a caret and phones get their keyboard; the panel's canvas text
 * cannot take typed input on its own. Returns a close handle (safe to call
 * twice) for panel teardown.
 */
export function openPageNameInput(
  scene: Phaser.Scene,
  opts: PageNameInputOptions,
  doc: Document | undefined = typeof document === "undefined"
    ? undefined
    : document,
): () => void {
  if (!doc?.body) return () => {};
  const canvas = scene.game?.canvas;
  const frame = canvas?.getBoundingClientRect?.() ?? null;
  const box = pageNameInputFrame(opts.rect, frame);
  const input = doc.createElement("input");
  input.type = "text";
  input.maxLength = SPELL_BAR_PAGE_NAME_MAX;
  input.value = opts.initial;
  input.setAttribute("aria-label", "Loadout page name");
  input.style.cssText = [
    "position:fixed",
    "z-index:10000",
    "margin:0",
    "padding:0 4px",
    "border:1px solid #fbbf24",
    "border-radius:2px",
    "background:#1e1b4b",
    "color:#fde68a",
    "font-family:inherit",
    "font-size:16px",
    "text-align:center",
    "box-sizing:border-box",
  ].join(";");
  input.style.left = `${box.left}px`;
  input.style.top = `${box.top}px`;
  input.style.width = `${box.width}px`;
  input.style.height = `${box.height}px`;

  let settled = false;
  const remove = () => {
    if (input.isConnected) input.remove();
  };
  // Teardown settles first: removing a focused input can fire a late blur,
  // which must not submit into a panel that is already gone.
  const close = () => {
    settled = true;
    remove();
  };
  const commit = () => {
    if (settled) return;
    settled = true;
    const name = normalizePageName(input.value);
    remove();
    opts.onSubmit(name);
  };
  const cancel = () => {
    if (settled) return;
    settled = true;
    remove();
    opts.onCancel();
  };
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      commit();
    } else if (event.key === "Escape") {
      event.preventDefault();
      cancel();
    }
  });
  input.addEventListener("blur", commit);
  doc.body.appendChild(input);
  input.focus();
  input.select();
  return close;
}
