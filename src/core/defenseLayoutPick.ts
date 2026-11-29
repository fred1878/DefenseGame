import type { SaveGame } from "./save/saveTypes";
import { findLayout, parseLayoutRef } from "../structures/layouts";
import type { DefenseLayoutRef } from "../structures/structureTypes";

/**
 * The layout the next Endless / Wave Planner run starts with, chosen on the
 * setup panels. Kept in the registry (not the save): it is a debug-mode
 * setting, defaults to the current base layout and resets when it dangles.
 */
export const DEFENSE_LAYOUT_PICK_KEY = "defenseLayoutPick";

/** The pick, or the base layout when none is set or the saved layout is gone. */
export function readLayoutPick(
  registry: Phaser.Data.DataManager,
  save: SaveGame | undefined,
): DefenseLayoutRef {
  const ref = parseLayoutRef(registry.get(DEFENSE_LAYOUT_PICK_KEY));
  if (ref.kind === "saved" && (!save || !findLayout(save, ref.id))) {
    return { kind: "base" };
  }
  return ref;
}

export function setLayoutPick(
  registry: Phaser.Data.DataManager,
  ref: DefenseLayoutRef,
): void {
  registry.set(DEFENSE_LAYOUT_PICK_KEY, ref);
}

/** Cycle: Current layout → each saved layout in order → Current layout. */
export function nextLayoutPick(
  save: SaveGame,
  current: DefenseLayoutRef,
): DefenseLayoutRef {
  const layouts = save.defense.layouts;
  if (layouts.length === 0) return { kind: "base" };
  if (current.kind === "base") return { kind: "saved", id: layouts[0]!.id };
  const i = layouts.findIndex((l) => l.id === current.id);
  const next = layouts[i + 1];
  return next ? { kind: "saved", id: next.id } : { kind: "base" };
}

/** Button text for a pick (names are cut to fit the button). */
export function layoutPickLabel(
  save: SaveGame,
  ref: DefenseLayoutRef,
  maxChars = 16,
): string {
  if (ref.kind === "base") return "Layout: Current";
  const name = findLayout(save, ref.id)?.name ?? "Current";
  const cut = name.length > maxChars ? `${name.slice(0, maxChars - 1)}…` : name;
  return `Layout: ${cut}`;
}
