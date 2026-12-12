/**
 * `items.json` subtypes and bases: the subtype table, the implicit stat, and
 * the melee and ranged weapon profiles a base declares.
 */
import { COMBAT_FX_TEXTURE } from "../../content/assets";
import {
  requireRecord,
  requireNumberFields,
  requireString,
  requireOneOf,
  requireArray,
  requireFiniteNumber,
  ConfigLoadError,
} from "./configValidation";
import {
  type MeleeWeaponProfile,
  type RangedWeaponProfile,
  type ItemType,
  type SubtypeSlot,
  type SubtypeId,
  type SubtypeDef,
  SUBTYPE_IDS,
  SUBTYPE_SLOTS,
  type FlatStatId,
  FLAT_STAT_IDS,
  type ItemBase,
  ITEM_TYPES,
} from "../../gear/gearTypes";
import {
  ITEMS_MELEE_BOOT_KEYS,
  ITEMS_RANGED_BOOT_KEYS,
} from "./itemsConfigKeys";
import { parseHexColor, requireDamageType } from "./normalizeItemFields";
import { normalizeModifierList } from "./normalizeModifiers";

function normalizeMelee(raw: unknown, path: string): MeleeWeaponProfile {
  const row = requireRecord(raw, path);
  const nums = requireNumberFields(row, ITEMS_MELEE_BOOT_KEYS, path) as Record<
    (typeof ITEMS_MELEE_BOOT_KEYS)[number],
    number
  >;
  return { style: requireString(row.style, `${path}.style`), ...nums };
}

function normalizeRanged(raw: unknown, path: string): RangedWeaponProfile {
  const row = requireRecord(raw, path);
  const nums = requireNumberFields(row, ITEMS_RANGED_BOOT_KEYS, path) as Record<
    (typeof ITEMS_RANGED_BOOT_KEYS)[number],
    number
  >;
  const projectileKey = requireOneOf(
    row.projectile,
    Object.keys(COMBAT_FX_TEXTURE) as (keyof typeof COMBAT_FX_TEXTURE)[],
    `${path}.projectile`,
  );
  const out: RangedWeaponProfile = {
    style: requireString(row.style, `${path}.style`),
    ...nums,
    projectile: COMBAT_FX_TEXTURE[projectileKey],
  };
  if (row.projectileTint !== undefined) {
    out.projectileTint = parseHexColor(
      row.projectileTint,
      `${path}.projectileTint`,
    );
  }
  return out;
}

/** Which subtype slot an item type belongs to (null for rings / trinkets). */
function subtypeSlotFor(type: ItemType): SubtypeSlot | null {
  if (type === "meleeWeapon") return "meleeWeapon";
  if (type === "rangedWeapon") return "rangedWeapon";
  if (type === "ring" || type === "trinket") return null;
  return "armour";
}

const SUBTYPE_SLOT_BY_ID: Record<SubtypeId, SubtypeSlot> = {
  sword: "meleeWeapon",
  axe: "meleeWeapon",
  spear: "meleeWeapon",
  hammer: "meleeWeapon",
  dagger: "meleeWeapon",
  greatsword: "meleeWeapon",
  bow: "rangedWeapon",
  crossbow: "rangedWeapon",
  javelin: "rangedWeapon",
  sling: "rangedWeapon",
  cloth: "armour",
  leather: "armour",
  mail: "armour",
  plate: "armour",
};

function defaultSubtype(id: SubtypeId): SubtypeDef {
  return {
    id,
    label: id.charAt(0).toUpperCase() + id.slice(1),
    slot: SUBTYPE_SLOT_BY_ID[id],
    family: id,
    tags: [],
  };
}

/**
 * Every subtype, authored rows overriding the defaults. A base may rely on the
 * default row, so adding a subtype does not force a `subtypes` block.
 */

export function normalizeSubtypes(raw: unknown): Record<SubtypeId, SubtypeDef> {
  const out = Object.fromEntries(
    SUBTYPE_IDS.map((id) => [id, defaultSubtype(id)]),
  ) as Record<SubtypeId, SubtypeDef>;
  if (raw === undefined) return out;
  const rec = requireRecord(raw, "items.subtypes");
  for (const [key, value] of Object.entries(rec)) {
    const id = requireOneOf<SubtypeId>(key, SUBTYPE_IDS, "items.subtypes");
    const path = `items.subtypes.${key}`;
    const row = requireRecord(value, path);
    out[id] = {
      id,
      label: requireString(row.label, `${path}.label`),
      slot:
        row.slot === undefined
          ? SUBTYPE_SLOT_BY_ID[id]
          : requireOneOf<SubtypeSlot>(row.slot, SUBTYPE_SLOTS, `${path}.slot`),
      family: requireString(row.family, `${path}.family`),
      tags:
        row.tags === undefined
          ? []
          : requireArray(row.tags, `${path}.tags`).map((t, i) =>
              requireString(t, `${path}.tags[${i}]`),
            ),
      ...(row.damageType === undefined
        ? {}
        : {
            damageType: requireDamageType(row.damageType, `${path}.damageType`),
          }),
      ...(row.implicit === undefined
        ? {}
        : { implicit: normalizeImplicit(row.implicit, `${path}.implicit`) }),
    };
  }
  return out;
}

function normalizeImplicit(
  raw: unknown,
  path: string,
): { stat: FlatStatId; min: number; max: number } {
  const row = requireRecord(raw, path);
  const stat = requireOneOf<FlatStatId>(
    row.stat,
    FLAT_STAT_IDS,
    `${path}.stat`,
  );
  const min = requireFiniteNumber(row.min, `${path}.min`);
  const max = requireFiniteNumber(row.max, `${path}.max`);
  if (max < min) {
    throw new ConfigLoadError(`${path}.max must be >= min`);
  }
  return { stat, min, max };
}

export function normalizeBase(
  id: string,
  raw: unknown,
  subtypes: Record<SubtypeId, SubtypeDef>,
): ItemBase {
  const path = `items.bases.${id}`;
  const row = requireRecord(raw, path);
  const type = requireOneOf<ItemType>(row.type, ITEM_TYPES, `${path}.type`);
  const base: ItemBase = {
    id,
    name: requireString(row.name, `${path}.name`),
    type,
    minItemLevel: requireFiniteNumber(row.minItemLevel, `${path}.minItemLevel`),
    price: requireFiniteNumber(row.price, `${path}.price`),
    modifiers: normalizeModifierList(row.modifiers, `${path}.modifiers`),
  };
  if (type === "meleeWeapon") {
    base.melee = normalizeMelee(row.melee, `${path}.melee`);
  } else if (type === "rangedWeapon") {
    base.ranged = normalizeRanged(row.ranged, `${path}.ranged`);
  }
  // Every weapon and armour base names its subtype; jewellery has none. The
  // animation `style` is presentation only and never stands in for it.
  const declared = row.subtype;
  const wanted = subtypeSlotFor(type);
  if (declared === undefined) {
    if (wanted) {
      throw new ConfigLoadError(`${path}: a ${type} needs a subtype`);
    }
    return base;
  }
  const subtype = requireOneOf<SubtypeId>(
    declared,
    SUBTYPE_IDS,
    `${path}.subtype`,
  );
  if (!wanted) {
    throw new ConfigLoadError(
      `${path}.subtype: a ${type} takes no subtype (jewellery has none)`,
    );
  }
  const slot = subtypes[subtype].slot;
  if (slot !== wanted) {
    throw new ConfigLoadError(
      `${path}.subtype: "${subtype}" is a ${slot}, not a ${wanted}`,
    );
  }
  base.subtype = subtype;
  // A weapon's hit type is its subtype's damage type; every weapon subtype
  // authors one, and an unauthored one falls back to `impact`.
  const damageType = subtypes[subtype].damageType ?? "impact";
  if (base.melee) base.melee.damageType = damageType;
  if (base.ranged) base.ranged.damageType = damageType;
  return base;
}
