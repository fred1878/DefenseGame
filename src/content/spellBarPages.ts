import { SPELL_BAR } from "../config";
import { spellById, type SpellId } from "./spells";
import { normalizeBarSlots } from "./spellBarSortSlots";

/** One loadout page: the 4×2 bar and its auto-cast ids. */
export type SpellBarPage = {
  /** Player-given name, or the page's default when it was never renamed. */
  name: string;
  slots: SpellId[];
  autoCastSpellIds: SpellId[];
};

export type SpellBarPages = {
  pages: SpellBarPage[];
  activePage: number;
};

/** A saved spell bar, or the partial shape an older save holds. */
export type SpellBarSource = {
  slots?: readonly SpellId[];
  autoCastSpellIds?: readonly SpellId[];
  pages?: unknown;
  activePage?: unknown;
};

/** Pages the panel shows; the mockup's three loadouts. */
export const SPELL_BAR_PAGE_COUNT = 3;
export const SPELL_BAR_PAGE_NAME_MAX = 20;
export const SPELL_BAR_PAGE_NUMERALS = ["I", "II", "III"] as const;

/**
 * The mockup's starting names (`mockups/spell-bar-menu`), shown until the player
 * renames a page. An empty stored name falls back to the default, so a tab
 * always carries a name.
 */
export const SPELL_BAR_PAGE_NAMES = ["Ember", "Rime", "Storm"] as const;

/** Default name for page `index` (wraps for any page count). */
export function defaultPageName(index: number): string {
  const names = SPELL_BAR_PAGE_NAMES;
  return names[index % names.length] ?? `Page ${index + 1}`;
}

/** Trim + clip a typed page name; anything non-string reads as unnamed. */
export function normalizePageName(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.trim().slice(0, SPELL_BAR_PAGE_NAME_MAX);
}

type RemapSpellId = (id: SpellId) => SpellId;

const NO_REMAP: RemapSpellId = (id) => id;

function normalizeSlots(raw: unknown, remapId: RemapSpellId): SpellId[] {
  const ids = Array.isArray(raw) ? raw : [];
  const known = ids.map((id) => {
    if (typeof id !== "string") return "";
    // Legacy ids are remapped before the catalog check, so `nova` survives.
    const mapped = remapId(id);
    return spellById(mapped) ? mapped : "";
  });
  return normalizeBarSlots(known, SPELL_BAR.slotCount);
}

/** Auto-cast ids that are still on the page's bar, deduped. */
function normalizePageAutoCast(
  raw: unknown,
  slots: readonly SpellId[],
): SpellId[] {
  if (!Array.isArray(raw)) return [];
  const onBar = new Set(slots.filter(Boolean));
  const out: SpellId[] = [];
  for (const id of raw) {
    if (typeof id === "string" && onBar.has(id) && !out.includes(id))
      out.push(id);
  }
  return out;
}

/**
 * Loadout pages of a save spell bar. A save from before pages
 * (`slots` + `autoCastSpellIds` only) becomes page I; the other pages start
 * empty so an existing loadout is never replaced by a preset.
 */
export function spellBarPages(
  raw: SpellBarSource,
  remapId: RemapSpellId = NO_REMAP,
): SpellBarPages {
  const active = Math.min(
    SPELL_BAR_PAGE_COUNT - 1,
    Math.max(0, Math.trunc(Number(raw.activePage ?? 0)) || 0),
  );
  const stored = Array.isArray(raw.pages) ? raw.pages : [];
  const pages: SpellBarPage[] = [];
  for (let i = 0; i < SPELL_BAR_PAGE_COUNT; i++) {
    const page = stored[i] as Partial<SpellBarPage> | undefined;
    if (page && typeof page === "object") {
      const slots = normalizeSlots(page.slots, remapId);
      pages.push({
        name: normalizePageName(page.name) || defaultPageName(i),
        slots,
        autoCastSpellIds: normalizePageAutoCast(page.autoCastSpellIds, slots),
      });
      continue;
    }
    if (i === 0) {
      const slots = normalizeSlots(raw.slots, remapId);
      pages.push({
        name: defaultPageName(0),
        slots,
        autoCastSpellIds: normalizePageAutoCast(raw.autoCastSpellIds, slots),
      });
      continue;
    }
    pages.push({
      name: defaultPageName(i),
      slots: normalizeSlots([], NO_REMAP),
      autoCastSpellIds: [],
    });
  }
  return { pages, activePage: active };
}

/**
 * The save shape: every page plus the mirror (`slots` / `autoCastSpellIds`) of
 * the active one, which is what defense and the HUD read.
 */
export function spellBarFromPages(state: SpellBarPages): {
  slots: SpellId[];
  autoCastSpellIds: SpellId[];
  pages: SpellBarPage[];
  activePage: number;
} {
  const pages = state.pages.map((page) => ({
    name: page.name,
    slots: [...page.slots],
    autoCastSpellIds: [...page.autoCastSpellIds],
  }));
  const active = pages[state.activePage] ?? pages[0]!;
  // The mirror is the active page's own array: one copy, and a later edit to
  // either side cannot drift from the other.
  return {
    slots: active.slots,
    autoCastSpellIds: active.autoCastSpellIds,
    pages,
    activePage: state.activePage,
  };
}
