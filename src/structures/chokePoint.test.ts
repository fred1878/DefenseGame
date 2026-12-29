import { describe, expect, it } from "vitest";
import {
  CHOKE_SPIKE_DAMAGE_MUL,
  CHOKE_SPIKE_SLOW_FRACTION,
  CHOKE_SPIKE_SLOW_MS,
  chokeSpikeUids,
  isSpikeChokePoint,
} from "./chokePoint";
import { tileKey } from "./placement";
import {
  tickSpikeTrap,
  type CombatTarget,
  type TrapSinks,
} from "./structureCombat";
import { createStructureRuntimes } from "./structureRuntime";
import { getStructuresConfig } from "./structuresConfig";
import { levelStats } from "./structureTypes";
import { useStructuresFixture } from "../test/structuresFixture";

useStructuresFixture();

describe("choke-point spike trap detection", () => {
  const field = { cols: 9, rows: 22 };
  const noRocks = new Set<number>();

  it("returns false for an open tile or a tile with only one solid neighbour", () => {
    const solid = new Set<number>([tileKey(3, 10)]);
    expect(isSpikeChokePoint(4, 10, new Set(), noRocks, field)).toBe(false);
    expect(isSpikeChokePoint(4, 10, solid, noRocks, field)).toBe(false);
    // Terrain-only flanking (field edge + rock, no player solid structure) does not grant choke bonus.
    expect(
      isSpikeChokePoint(0, 10, new Set(), new Set([tileKey(1, 10)]), field),
    ).toBe(false);
  });

  it("detects a 2-tile walkable funnel between two barricades, but not a 3-tile wide gap", () => {
    const cfg = getStructuresConfig();
    // 2-tile gap: walls at x=2 and x=5; spikes at x=3 and x=4 are both chokes.
    const twoTile = chokeSpikeUids(
      cfg,
      [
        { uid: "w1", typeId: "palisade", tileX: 2, tileY: 10, alive: true },
        { uid: "t1", typeId: "spike_trap", tileX: 3, tileY: 10, alive: true },
        { uid: "t2", typeId: "spike_trap", tileX: 4, tileY: 10, alive: true },
        { uid: "w2", typeId: "palisade", tileX: 5, tileY: 10, alive: true },
      ],
      noRocks,
      field,
    );
    expect(twoTile.has("t1")).toBe(true);
    expect(twoTile.has("t2")).toBe(true);

    // 3-tile wide gap: walls at x=2 and x=6; spike at x=3 is NOT a choke.
    const threeTile = chokeSpikeUids(
      cfg,
      [
        { uid: "w1", typeId: "palisade", tileX: 2, tileY: 10, alive: true },
        { uid: "t1", typeId: "spike_trap", tileX: 3, tileY: 10, alive: true },
        { uid: "w2", typeId: "palisade", tileX: 6, tileY: 10, alive: true },
      ],
      noRocks,
      field,
    );
    expect(threeTile.has("t1")).toBe(false);
  });

  it("detects horizontal flanking by two solid structures", () => {
    const cfg = getStructuresConfig();
    const uids = chokeSpikeUids(
      cfg,
      [
        { uid: "w1", typeId: "palisade", tileX: 3, tileY: 10, alive: true },
        { uid: "t1", typeId: "spike_trap", tileX: 4, tileY: 10, alive: true },
        { uid: "w2", typeId: "palisade", tileX: 5, tileY: 10, alive: true },
      ],
      noRocks,
      field,
    );
    expect(uids.has("t1")).toBe(true);
  });

  it("detects vertical flanking and field-edge or rock flanking", () => {
    const cfg = getStructuresConfig();
    const rocks = new Set<number>([tileKey(6, 12)]);
    const uids = chokeSpikeUids(
      cfg,
      [
        // Vertically flanked by two walls
        { uid: "v1", typeId: "wall", tileX: 2, tileY: 9, alive: true },
        { uid: "tv", typeId: "spike_trap", tileX: 2, tileY: 10, alive: true },
        { uid: "v2", typeId: "wall", tileX: 2, tileY: 11, alive: true },
        // Flanked by left field edge (x = -1) and a palisade at x = 1
        { uid: "te", typeId: "spike_trap", tileX: 0, tileY: 12, alive: true },
        { uid: "we", typeId: "palisade", tileX: 1, tileY: 12, alive: true },
        // Flanked by a palisade at x = 4 and a rock at x = 6
        { uid: "wr", typeId: "palisade", tileX: 4, tileY: 12, alive: true },
        { uid: "tr", typeId: "spike_trap", tileX: 5, tileY: 12, alive: true },
      ],
      rocks,
      field,
    );
    expect(uids.has("tv")).toBe(true);
    expect(uids.has("te")).toBe(true);
    expect(uids.has("tr")).toBe(true);
  });

  it("drops choke status when a flanking wall is dead, and ignores non-solid traps as flankers", () => {
    const cfg = getStructuresConfig();
    const uids = chokeSpikeUids(
      cfg,
      [
        { uid: "w1", typeId: "palisade", tileX: 3, tileY: 10, alive: true },
        { uid: "t1", typeId: "spike_trap", tileX: 4, tileY: 10, alive: true },
        { uid: "w2", typeId: "palisade", tileX: 5, tileY: 10, alive: false },
        { uid: "t2", typeId: "spike_trap", tileX: 6, tileY: 10, alive: true },
        { uid: "t3", typeId: "tar_pit", tileX: 7, tileY: 10, alive: true },
      ],
      noRocks,
      field,
    );
    expect(uids.size).toBe(0);
  });

  it("counts multi-tile solid structures (2x2 ballista) as flankers", () => {
    const cfg = getStructuresConfig();
    const uids = chokeSpikeUids(
      cfg,
      [
        { uid: "b1", typeId: "ballista", tileX: 2, tileY: 9, alive: true }, // occupies cols 2..3, rows 9..10
        { uid: "t1", typeId: "spike_trap", tileX: 4, tileY: 10, alive: true },
        { uid: "w1", typeId: "palisade", tileX: 5, tileY: 10, alive: true },
      ],
      noRocks,
      field,
    );
    expect(uids.has("t1")).toBe(true);
  });
});

describe("tickSpikeTrap choke-point synergy", () => {
  it("applies +25% damage and 25% slow for 900 ms when in a choke point", () => {
    const cfg = getStructuresConfig();
    const stats = levelStats(cfg.types.spike_trap, 1);
    const [openTrap, chokeTrap] = createStructureRuntimes(cfg, [
      { uid: "s1", typeId: "spike_trap", tileX: 2, tileY: 10, level: 1, hp: 0 },
      { uid: "s2", typeId: "spike_trap", tileX: 4, tileY: 10, level: 1, hp: 0 },
    ]);

    const openHits: number[] = [];
    const openSlows: Array<{ pct: number; ms: number }> = [];
    const openSinks: TrapSinks = {
      hurt: (_id, amt) => openHits.push(amt),
      slow: (_id, pct, ms) => openSlows.push({ pct, ms }),
    };
    const eOpen: CombatTarget = {
      id: "e1",
      x: openTrap!.rect.x,
      y: openTrap!.rect.y,
      radius: 16,
    };
    expect(tickSpikeTrap(openTrap!, stats, [eOpen], 16, openSinks, false)).toBe(
      1,
    );
    expect(openHits).toEqual([stats.damage]);
    expect(openSlows).toEqual([]);

    const chokeHits: number[] = [];
    const chokeSlows: Array<{ pct: number; ms: number }> = [];
    const chokeSinks: TrapSinks = {
      hurt: (_id, amt) => chokeHits.push(amt),
      slow: (_id, pct, ms) => chokeSlows.push({ pct, ms }),
    };
    const eChoke: CombatTarget = {
      id: "e2",
      x: chokeTrap!.rect.x,
      y: chokeTrap!.rect.y,
      radius: 16,
    };
    expect(
      tickSpikeTrap(chokeTrap!, stats, [eChoke], 16, chokeSinks, true),
    ).toBe(1);
    expect(chokeHits).toEqual([
      Math.round((stats.damage ?? 0) * CHOKE_SPIKE_DAMAGE_MUL),
    ]);
    expect(chokeSlows).toEqual([
      { pct: CHOKE_SPIKE_SLOW_FRACTION, ms: CHOKE_SPIKE_SLOW_MS },
    ]);
  });
});
