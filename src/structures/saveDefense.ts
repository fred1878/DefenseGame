import { defenseFieldTiles } from "../config/defense";
import { footprintTiles, tileKey } from "./placement";
import { attachSpikes } from "./spikeMount";
import { getStructuresConfig } from "./structuresConfig";
import {
  freshStats,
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

function normalizeLayoutStructure(
  raw: unknown,
  cfg: StructuresConfig,
): LayoutStructure | null {
  if (!isRecord(raw) || !isStructureTypeId(raw.typeId)) return null;
  const tileX = wholeInt(raw.tileX);
  const tileY = wholeInt(raw.tileY);
  if (tileX === null || tileY === null) return null;
  // Type renames and ladder reshapes are save migrations (`SAVE_MIGRATIONS`),
  // not read-time fix-ups: a fix-up here would run on every load.
  const level = Math.min(
    cfg.types[raw.typeId].levels.length,
    Math.max(1, wholeInt(raw.level) ?? 1),
  );
  return { typeId: raw.typeId, tileX, tileY, level };
}

/** Drop footprints outside the field / overlapping an earlier entry. */
function dropInvalidFootprints<
  T extends { typeId: LayoutStructure["typeId"]; tileX: number; tileY: number },
>(items: T[], cfg: StructuresConfig): T[] {
  const field = defenseFieldTiles();
  const fieldKnown = field.cols > 0 && field.rows > 0;
  const taken = new Set<number>();
  const out: T[] = [];
  for (const item of items) {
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

function finite(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function normalizePlaced(
  raw: unknown,
  cfg: StructuresConfig,
): PlacedStructure | null {
  const base = normalizeLayoutStructure(raw, cfg);
  if (!base || !isRecord(raw)) return null;
  const uid =
    typeof raw.uid === "string" && raw.uid.length > 0 ? raw.uid : null;
  if (!uid) return null;
  const full = freshStats(cfg.types[base.typeId], base.level);
  const placed: PlacedStructure = {
    uid,
    ...base,
    hp: Math.min(full.hp, Math.max(0, finite(raw.hp) ?? full.hp)),
  };
  if (full.charges !== undefined) {
    const charges = finite(raw.charges);
    placed.charges =
      charges === null
        ? full.charges
        : Math.max(0, Math.min(full.charges, Math.floor(charges)));
  }
  if (raw.ruined === true) placed.ruined = true;
  if (
    base.typeId === "spike_trap" &&
    typeof raw.anchorUid === "string" &&
    raw.anchorUid.length > 0
  ) {
    placed.anchorUid = raw.anchorUid;
  }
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
  cfg: StructuresConfig,
): SavedLayout | null {
  if (!isRecord(raw)) return null;
  const id =
    typeof raw.id === "string" && raw.id.length > 0
      ? raw.id
      : `layout-${index + 1}`;
  const list = Array.isArray(raw.structures) ? raw.structures : [];
  const structures = dropInvalidFootprints(
    list
      .map((s) => normalizeLayoutStructure(s, cfg))
      .filter((s): s is LayoutStructure => s !== null),
    cfg,
  ).slice(0, cfg.sandboxMaxStructures);
  return {
    id,
    name: normalizeLayoutName(
      raw.name,
      cfg.layoutNameMaxLen,
      `Layout ${index + 1}`,
    ),
    structures,
  };
}

/**
 * Tolerant read of `SaveGame.defense`: saves without the field, bad entries
 * and unknown types normalise to something safe (dropped, clamped or empty)
 * instead of failing the load, and each entry is re-validated against today's
 * `structures.json` (boot loads it first). Type renames belong in
 * `SAVE_MIGRATIONS`, not here: a read-time fix-up would run on every load.
 */
export function normalizeSaveDefense(raw: unknown): SaveDefense {
  if (!isRecord(raw)) return createEmptySaveDefense();
  const cfg = getStructuresConfig();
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
    .slice(0, cfg.maxSavedLayouts);
  // Wall-mounted spikes: keep a valid anchor or mount on an adjacent wall.
  // Unmounted spikes are left for the v7 -> v8 migration, which refunds them.
  const attached = attachSpikes(cfg, dropInvalidFootprints(placedList, cfg));
  return {
    structures: [...attached.structures, ...attached.dropped],
    layouts,
  };
}
