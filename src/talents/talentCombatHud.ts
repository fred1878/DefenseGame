import type {
  TalentBuffSnapshot,
  TalentBuffView,
} from "./talentCombatHudTypes";
import { stackBuffViews } from "./talentCombatHudStacks";
import { windowBuffViews } from "./talentCombatHudWindows";

/**
 * What the HUD strip draws from the talent and gear-ramp state, in modules:
 *
 * - `talentCombatHudTypes` — the tile, icon and snapshot shapes.
 * - `talentCombatHudEvents` — the callout queue, the layer's only state.
 * - `talentCombatHudIcons` — the icon art, and the icons to bake at load.
 * - `talentCombatHudStacks` — the tiles that report a climbing count.
 * - `talentCombatHudWindows` — the tiles that report a countdown.
 * - `talentCombatHudRamps` — the gear ramp rows.
 *
 * This file stays the path every caller imports: it re-exports every module
 * and owns the strip's stable tile order. Nothing here writes combat state —
 * the runtime hands over one `TalentBuffSnapshot` per frame — so the
 * presentation can be read (and tested) without the state machine behind it.
 */

export type {
  TalentBuffIcon,
  TalentBuffSnapshot,
  TalentBuffView,
} from "./talentCombatHudTypes";
export type { TalentHudEvent } from "./talentCombatHudEvents";
export {
  clearTalentHudEvents,
  drainTalentHudEvents,
  queueTalentHudEvent,
} from "./talentCombatHudEvents";
export { warmIconsFor } from "./talentCombatHudIcons";
export { gearRampBuffViews } from "./talentCombatHudRamps";

/**
 * Every buff the HUD strip shows right now, in a stable order: the counts that
 * climb, then the windows that lapse. Only live buffs are returned — a lapsed
 * window drops out instead of showing a zero-second entry.
 */
export function buffViewsFrom(s: TalentBuffSnapshot): TalentBuffView[] {
  return [...stackBuffViews(s), ...windowBuffViews(s)];
}
