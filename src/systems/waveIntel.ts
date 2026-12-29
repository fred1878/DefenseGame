import type { EnemyDef, WaveDef } from "../core/data/DataStore";
import type { SaveGame } from "../core/save/saveTypes";
import { hasPermanent } from "./permanents";

function enemyLabel(
  enemyId: string,
  enemies: Record<string, Pick<EnemyDef, "displayName">> | undefined,
): string {
  const named = enemies?.[enemyId]?.displayName;
  if (named) return named;
  const spaced = enemyId.replace(/[_-]+/g, " ").trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/**
 * Tonight's wave groups for a save that owns `wave_intel`. Empty when the
 * permanent is missing or the wave has no groups.
 */
export function waveIntelLine(
  save: SaveGame,
  wave: WaveDef | undefined,
  enemies?: Record<string, Pick<EnemyDef, "displayName">>,
): string {
  if (!hasPermanent(save, "wave_intel") || !wave) return "";
  const counts = new Map<string, number>();
  for (const group of wave.groups) {
    counts.set(group.enemyId, (counts.get(group.enemyId) ?? 0) + group.count);
  }
  if (counts.size === 0) return "";
  const parts = [...counts.entries()].map(
    ([enemyId, count]) => `${count} ${enemyLabel(enemyId, enemies)}`,
  );
  return `Tonight: ${parts.join(", ")}`;
}
