/** One `items.json` unique: base, rarity band, procs, mechanics and active. */
import {
  requireRecord,
  requireOneOf,
  requireString,
  requireFiniteNumber,
  ConfigLoadError,
  requireArray,
} from "./configValidation";
import {
  type ActiveAbilityDef,
  type ItemBase,
  type UniqueDef,
  type RarityId,
  RARITY_IDS,
} from "../../gear/gearTypes";
import { normalizeGearMechanic } from "./normalizeGearMechanics";
import {
  normalizeModifierList,
  normalizeOnHitProc,
} from "./normalizeModifiers";

/** Active ability granted by a unique (`items.json` `uniques.*.active`). */
function normalizeActiveAbility(raw: unknown, path: string): ActiveAbilityDef {
  const row = requireRecord(raw, path);
  const effect = requireRecord(row.effect, `${path}.effect`);
  const kind = requireOneOf(effect.kind, ["rally"], `${path}.effect.kind`);
  return {
    id: requireString(row.id, `${path}.id`),
    name: requireString(row.name, `${path}.name`),
    cooldownMs: requireFiniteNumber(row.cooldownMs, `${path}.cooldownMs`),
    effect: {
      kind,
      healPct: requireFiniteNumber(effect.healPct, `${path}.effect.healPct`),
      attackSpeedPct: requireFiniteNumber(
        effect.attackSpeedPct,
        `${path}.effect.attackSpeedPct`,
      ),
      durationMs: requireFiniteNumber(
        effect.durationMs,
        `${path}.effect.durationMs`,
      ),
    },
  };
}

export function normalizeUnique(
  id: string,
  raw: unknown,
  bases: Record<string, ItemBase>,
): UniqueDef {
  const path = `items.uniques.${id}`;
  const row = requireRecord(raw, path);
  const baseId = requireString(row.baseId, `${path}.baseId`);
  if (!bases[baseId]) {
    throw new ConfigLoadError(`${path}.baseId: unknown base "${baseId}"`);
  }
  const rarity = requireOneOf<RarityId>(
    row.rarity,
    RARITY_IDS,
    `${path}.rarity`,
  );
  if (rarity === "common") {
    throw new ConfigLoadError(`${path}.rarity: uniques start at magic`);
  }
  const itemLevel = requireFiniteNumber(row.itemLevel, `${path}.itemLevel`);
  // Every unique drops inside a band: it appears at `itemLevel` and stops at
  // `maxItemLevel` (exclusive), so early uniques leave the pool instead of
  // competing with the ones authored for the current stretch of the campaign.
  const maxItemLevel = requireFiniteNumber(
    row.maxItemLevel,
    `${path}.maxItemLevel`,
  );
  if (!(maxItemLevel > itemLevel)) {
    throw new ConfigLoadError(
      `${path}.maxItemLevel must be greater than itemLevel (${itemLevel})`,
    );
  }
  return {
    id,
    name: requireString(row.name, `${path}.name`),
    rarity,
    baseId,
    itemLevel,
    maxItemLevel,
    price: requireFiniteNumber(row.price, `${path}.price`),
    modifiers: normalizeModifierList(row.modifiers, `${path}.modifiers`),
    procs: requireArray(row.procs, `${path}.procs`).map((p, i) =>
      normalizeOnHitProc(p, `${path}.procs[${i}]`),
    ),
    mechanics:
      row.mechanics === undefined
        ? []
        : requireArray(row.mechanics, `${path}.mechanics`).map((m, i) =>
            normalizeGearMechanic(m, `${path}.mechanics[${i}]`),
          ),
    active:
      row.active === undefined
        ? null
        : normalizeActiveAbility(row.active, `${path}.active`),
    ...(row.setId === undefined
      ? {}
      : { setId: requireString(row.setId, `${path}.setId`) }),
    note: typeof row.note === "string" ? row.note : "",
  };
}
