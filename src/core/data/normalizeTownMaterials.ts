import { requireRecord, requireString } from "./configValidation";
import { normalizeRows, normalizeStringList } from "./normalizeDaytimeRows";

export const TOWN_MATERIALS_FILE_BOOT_KEYS = ["materials"] as const;
export const TOWN_MATERIAL_ROW_BOOT_KEYS = [
  "id",
  "sources",
  "spendAt",
  "effect",
] as const;

export type TownMaterialDef = {
  id: string;
  sources: string[];
  spendAt: string;
  effect: string;
};

export type TownMaterialsConfig = {
  materials: TownMaterialDef[];
};

function normalizeMaterial(
  row: Record<string, unknown>,
  path: string,
): TownMaterialDef {
  return {
    id: requireString(row.id, `${path}.id`),
    sources: normalizeStringList(row.sources, `${path}.sources`),
    spendAt: requireString(row.spendAt, `${path}.spendAt`),
    effect: requireString(row.effect, `${path}.effect`),
  };
}

/** Validate `public/data/town_materials.json`. */
export function normalizeTownMaterials(raw: unknown): TownMaterialsConfig {
  const root = requireRecord(raw, "town_materials");
  return {
    materials: normalizeRows(
      root.materials,
      "town_materials.materials",
      normalizeMaterial,
    ),
  };
}
