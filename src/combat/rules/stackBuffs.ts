/**
 * Stacking, decaying buffs, shared by gear mechanics and talents so the same
 * behaviour is written once: each stack adds `perStackPct`, a buff holds at
 * most `maxStacks`, and adding a stack refreshes the whole buff's timer (so a
 * sustained flurry stays up while it keeps landing). Callers supply an
 * `add` source id ("flurry" on a hit, "momentum" on a kill, "rally" on use).
 *
 * Pure timestamps (`now` in ms), no Phaser and no data file: the runtime owns
 * the clock, the tests pass the one they want.
 */
/** The combat event that feeds a stack buff. */
export type StackTrigger = "meleeHit" | "rangedHit" | "kill" | "use";

export type StackBuffDef = {
  /** Stable id; the same id from two sources merges into one buff. */
  id: string;
  /** Percent per live stack. */
  perStackPct: number;
  /** Most stacks of this buff at once. */
  maxStacks: number;
  /** How long each stack lives from the last stack added, in ms. */
  durationMs: number;
  /** Event that adds a stack; unset buffs are only added by explicit calls. */
  trigger?: StackTrigger;
  /** HUD look (title, icon, effect word); unset falls back to a generic tile. */
  look?: StackBuffLook;
};

/** What the HUD needs to draw one stack buff, carried by its definition. */
export type StackBuffLook = {
  /** Tile title and tooltip name. */
  label: string;
  /** Talent strip silhouette name for the tile art. */
  iconName: string;
  /** What one stack adds, for the tooltip text ("attack speed"). */
  effectLabel: string;
};

/** Shared looks for the stack buff kinds gear and talents both grant. */
export const STACK_BUFF_LOOKS = {
  flurry: {
    label: "Flurry",
    iconName: "sword-spin",
    effectLabel: "attack speed",
  },
  momentum: {
    label: "Momentum",
    iconName: "bloody-sword",
    effectLabel: "attack speed",
  },
  rally: {
    label: "Rally",
    iconName: "windy-stripes",
    effectLabel: "attack speed",
  },
} as const satisfies Record<string, StackBuffLook>;

/**
 * One def per id, summed field by field: an item and a talent both granting
 * flurry add their per-stack value, their stack cap and their window together,
 * so two sources of a buff are always worth more than either alone.
 */
export function mergeStackBuffDefs(
  defs: readonly StackBuffDef[],
): StackBuffDef[] {
  const out = new Map<string, StackBuffDef>();
  for (const def of defs) {
    const cur = out.get(def.id);
    if (!cur) {
      out.set(def.id, { ...def });
      continue;
    }
    const merged: StackBuffDef = {
      id: def.id,
      perStackPct: cur.perStackPct + def.perStackPct,
      maxStacks: cur.maxStacks + def.maxStacks,
      durationMs: cur.durationMs + def.durationMs,
    };
    const trigger = cur.trigger ?? def.trigger;
    if (trigger) merged.trigger = trigger;
    const look = cur.look ?? def.look;
    if (look) merged.look = look;
    out.set(def.id, merged);
  }
  return [...out.values()];
}

type LiveBuff = {
  stacks: number;
  /** When the whole buff lapses (refreshed by every add). */
  expiresAt: number;
};

/** One live buff, with the definition a HUD tile needs to draw it. */
export type LiveStackBuff = {
  id: string;
  stacks: number;
  maxStacks: number;
  perStackPct: number;
  durationMs: number;
  remainingMs: number;
};

/** The live state of a set of stacking buffs. */
export class StackBuffs {
  private defs = new Map<string, StackBuffDef>();
  private live = new Map<string, LiveBuff>();

  /** Replace the definitions and clear every live stack (loadout / run start). */
  configure(defs: readonly StackBuffDef[]): void {
    this.defs = new Map(mergeStackBuffDefs(defs).map((d) => [d.id, d]));
    this.live.clear();
  }

  /** Add one stack of `id`, refreshing the buff. False when it is not configured. */
  add(id: string, now: number): boolean {
    const def = this.defs.get(id);
    if (!def) return false;
    const cur = this.live.get(id);
    this.live.set(id, {
      stacks: Math.min(def.maxStacks, (cur?.stacks ?? 0) + 1),
      expiresAt: now + def.durationMs,
    });
    return true;
  }

  /** Drop every lapsed buff. True when something lapsed. */
  expire(now: number): boolean {
    let lapsed = false;
    for (const [id, buff] of this.live) {
      if (now >= buff.expiresAt) {
        this.live.delete(id);
        lapsed = true;
      }
    }
    return lapsed;
  }

  /** Every configured def, in the order it was installed. */
  allDefs(): StackBuffDef[] {
    return [...this.defs.values()];
  }

  /** Every live buff with its def, in configured order (lapses first). */
  liveBuffs(now: number): LiveStackBuff[] {
    this.expire(now);
    const out: LiveStackBuff[] = [];
    for (const [id, def] of this.defs) {
      const buff = this.live.get(id);
      if (!buff) continue;
      out.push({
        id,
        stacks: buff.stacks,
        maxStacks: def.maxStacks,
        perStackPct: def.perStackPct,
        durationMs: def.durationMs,
        remainingMs: buff.expiresAt - now,
      });
    }
    return out;
  }

  /** Def of one buff, or undefined when nothing grants it. */
  def(id: string): StackBuffDef | undefined {
    return this.defs.get(id);
  }

  /** Live stacks of one buff at `now` (lapses first). */
  stacks(id: string, now: number): number {
    this.expire(now);
    return this.live.get(id)?.stacks ?? 0;
  }

  /** Total percent from every live stack at `now` (lapses first). */
  totalPct(now: number): number {
    this.expire(now);
    let total = 0;
    for (const [id, buff] of this.live) {
      // configure clears the live stacks, so every live id has a def.
      total += buff.stacks * this.defs.get(id)!.perStackPct;
    }
    return total;
  }
}
