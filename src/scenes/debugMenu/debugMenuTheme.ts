import type { DebugMenuItem } from "../../debug/debugMenuLayout";

/** Depth of the sheet; the backdrop behind it sits at 400. */
export const DEPTH = 401;
/** Sheet palette: plain text, gold headings, green / grey switch states. */
export const C = {
  text: "#F4EDE1",
  gold: "#F2C75C",
  goldInt: 0xf2c75c,
  on: "#8BE39A",
  off: "#9A8F82",
  muted: "#B5AA9A",
  rule: 0x3d342c,
  segOn: 0x4a3a18,
};
export const FPS_STRIP_COLOR = "#9BF0A8";
export const W_TOGGLE = 78;
export const H_TOGGLE = 45;
export const INFO_R = 15;

/** The sheet's rows, top to bottom (DefenseUIbot mockup `debug-menu.html`). */
export function debugMenuItems(): DebugMenuItem[] {
  return [
    { kind: "section", label: "OVERLAYS" },
    { kind: "row", id: "hitboxes" },
    { kind: "row", id: "ranges" },
    { kind: "row", id: "touch" },
    { kind: "row", id: "paths" },
    { kind: "row", id: "fps" },
    { kind: "row", id: "minimap" },
    { kind: "section", label: "GRAPHICS" },
    { kind: "row", id: "filter" },
    { kind: "row", id: "cam" },
    { kind: "row", id: "renderer" },
    { kind: "row", id: "autoround" },
    { kind: "row", id: "world" },
    { kind: "row", id: "fullscreen" },
    { kind: "section", label: "AUDIO" },
    { kind: "row", id: "sfx" },
    { kind: "row", id: "music" },
    { kind: "section", label: "RUN" },
    { kind: "row", id: "seed" },
    { kind: "section", label: "CHEATS" },
    { kind: "row", id: "gold" },
    { kind: "row", id: "talents" },
    { kind: "row", id: "zerocd" },
    { kind: "row", id: "noaggro" },
    { kind: "row", id: "infwall" },
    { kind: "row", id: "infstruct" },
    { kind: "row", id: "sandbox" },
  ];
}
