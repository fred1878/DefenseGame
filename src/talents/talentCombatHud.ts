import type {
  TalentBuffSnapshot,
  TalentBuffView,
} from "./talentCombatHudTypes";
import { stackBuffViews } from "./talentCombatHudStacks";
import { windowBuffViews } from "./talentCombatHudWindows";

/**
 * What the HUD strip draws from the talent and gear-ramp state, in modules:
 *
 * - `buffDefinitions` — the shared tile definition for every buff source.
 * - `talentCombatHudTypes` — the tile, icon and snapshot shapes.
 * - `talentCombatHudEvents` — the callout queue, the layer's only state.
 * - `talentCombatHudIcons` — the icon art, and the icons to bake at load.
 * - `talentCombatHudStacks` — the tiles that report a climbing count.
 * - `talentCombatHudWindows` — the tiles that report a countdown.
 * - `talentCombatHudRamps` — the gear ramp, shared stack-buff and gear window rows.
 *
 * This file stays the path every caller imports: it re-exports the modules a
 * caller needs and owns the strip's stable tile order. Nothing here writes
 * combat state — the runtime hands over one `TalentBuffSnapshot` per frame — so
 * the presentation can be read (and tested) without the state machine behind
 * it.
 */

export type { TalentBuffIcon, TalentBuffView } from "./talentCombatHudTypes";
export {
  clearTalentHudEvents,
  drainTalentHudEvents,
} from "./talentCombatHudEvents";
export { warmIconsFor } from "./talentCombatHudIcons";
export {
  gearMechanicBuffViews,
  gearRampBuffViews,
  gearStackBuffViews,
  gearStackBuffWarmIcons,
} from "./talentCombatHudRamps";

/**
 * Every buff the HUD strip shows right now, in a stable order: the counts that
 * climb, then the windows that lapse. Only live buffs are returned — a lapsed
 * window drops out instead of showing a zero-second entry.
 */
export function buffViewsFrom(s: TalentBuffSnapshot): TalentBuffView[] {
  return [...stackBuffViews(s), ...windowBuffViews(s)];
}
