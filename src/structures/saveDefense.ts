import { defenseFieldTiles } from "../config/defense";
import { footprintTiles, tileKey } from "./placement";
import { getStructuresConfig, hasStructuresConfig } from "./structuresConfig";
import {
  isStructureTypeId,
  type LayoutStructure,
  type PlacedStructure,
  type SaveDefense,
  type SavedLayout,
  type StructuresConfig,
} from "./structureTypes";

export function createEmptySaveDefense(): SaveDefense {
  return { structures: [], layouts: [] };
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function wholeInt(v: unknown): number | null {
  return typeof v === "number" && Number.isInteger(v) ? v : null;
}

function normalizeLayoutStructure(raw: unknown): LayoutStructure | null {
  if (!isRecord(raw) || !isStructureTypeId(raw.typeId)) return null;
  const tileX = wholeInt(raw.tileX);
  const tileY = wholeInt(raw.tileY);
  if (tileX === null || tileY === null) return null;
  const level = Math.min(3, Math.max(1, wholeInt(raw.level) ?? 1));
  return { typeId: raw.typeId, tileX, tileY, level };
}

/** Drop footprints outside the field / overlapping an earlier entry. */
function dropInvalidFootprints<
  T extends { typeId: LayoutStructure["typeId"]; tileX: number; tileY: number },
>(items: T[], cfg: StructuresConfig | null): T[] {
  const field = defenseFieldTiles();
  const fieldKnown = field.cols > 0 && field.rows > 0;
  const taken = new Set<number>();
  const out: T[] = [];
  for (const item of items) {
    if (!cfg) {
      out.push(item);
      continue;
    }
    const tiles = footprintTiles(cfg, item.typeId, item.tileX, item.tileY);
    const inside = tiles.every(
      (t) =>
        t.tileX >= 0 &&
        t.tileY >= 0 &&
        (!fieldKnown || (t.tileX < field.cols && t.tileY < field.rows)),
    );
    if (!inside) continue;
    if (tiles.some((t) => taken.has(tileKey(t.tileX, t.tileY)))) continue;
    for (const t of tiles) taken.add(tileKey(t.tileX, t.tileY));
    out.push(item);
  }
  return out;
}

function normalizePlaced(
  raw: unknown,
  cfg: StructuresConfig | null,
): PlacedStructure | null {
  const base = normalizeLayoutStructure(raw);
  if (!base || !isRecord(raw)) return null;
  const uid =
    typeof raw.uid === "string" && raw.uid.length > 0 ? raw.uid : null;
  if (!uid) return null;
  const stats = cfg?.types[base.typeId].levels[base.level - 1];
  const maxHp = stats?.hp ?? Number.POSITIVE_INFINITY;
  const hpRaw =
    typeof raw.hp === "number" && Number.isFinite(raw.hp) ? raw.hp : maxHp;
  const placed: PlacedStructure = {
    uid,
    ...base,
    hp: Math.min(maxHp, Math.max(0, hpRaw)),
  };
  if (!Number.isFinite(placed.hp)) placed.hp = 0;
  const maxCharges = stats?.charges;
  if (typeof raw.charges === "number" && Number.isFinite(raw.charges)) {
    placed.charges = Math.max(
      0,
      Math.min(maxCharges ?? Number.POSITIVE_INFINITY, Math.floor(raw.charges)),
    );
    if (!Number.isFinite(placed.charges)) placed.charges = 0;
  } else if (maxCharges !== undefined) {
    placed.charges = maxCharges;
  }
  if (raw.ruined === true) placed.ruined = true;
  return placed;
}

export function normalizeLayoutName(
  raw: unknown,
  maxLen: number,
  fallback: string,
): string {
  const text = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim() : "";
  const cut = text.slice(0, maxLen).trim();
  return cut.length > 0 ? cut : fallback;
}

function normalizeLayout(
  raw: unknown,
  index: number,
  cfg: StructuresConfig | null,
): SavedLayout | null {
  if (!isRecord(raw)) return null;
  const id =
    typeof raw.id === "string" && raw.id.length > 0
      ? raw.id
      : `layout-${index + 1}`;
  const list = Array.isArray(raw.structures) ? raw.structures : [];
  const structures = dropInvalidFootprints(
    list
      .map(normalizeLayoutStructure)
      .filter((s): s is LayoutStructure => s !== null),
    cfg,
  ).slice(0, cfg?.sandboxMaxStructures ?? list.length);
  return {
    id,
    name: normalizeLayoutName(
      raw.name,
      cfg?.layoutNameMaxLen ?? 24,
      `Layout ${index + 1}`,
    ),
    structures,
  };
}

/**
 * Tolerant read of `SaveGame.defense`: old saves (no field), bad entries and
 * unknown types normalise to something safe instead of failing the load.
 */
export function normalizeSaveDefense(raw: unknown): SaveDefense {
  if (!isRecord(raw)) return createEmptySaveDefense();
  const cfg = hasStructuresConfig() ? getStructuresConfig() : null;
  const seenUids = new Set<string>();
  const placedList = (Array.isArray(raw.structures) ? raw.structures : [])
    .map((s) => normalizePlaced(s, cfg))
    .filter((s): s is PlacedStructure => {
      if (!s || seenUids.has(s.uid)) return false;
      seenUids.add(s.uid);
      return true;
    });
  const seenLayoutIds = new Set<string>();
  const layouts = (Array.isArray(raw.layouts) ? raw.layouts : [])
    .map((l, i) => normalizeLayout(l, i, cfg))
    .filter((l): l is SavedLayout => {
      if (!l || seenLayoutIds.has(l.id)) return false;
      seenLayoutIds.add(l.id);
      return true;
    })
    .slice(0, cfg?.maxSavedLayouts ?? Number.POSITIVE_INFINITY);
  return {
    structures: dropInvalidFootprints(placedList, cfg),
    layouts,
  };
}
