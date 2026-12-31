import { tuning } from "../../tuning/gameTuning";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SPELL_ICON_ASSETS, spellIconTextureKey } from "../../content/assets";
import { deriveGroundTapAutoCastSpellIds } from "../../content/spellGroundTapCast";
import { DAMAGE_NUMBER_KINDS } from "../../config/damageNumbers";
import { PRESENTATION_FAMILIES } from "../../combat/rules/damageTypes";
import { rollEncounterLootLine } from "../../systems/adventureEncounterLoot";
import { createRng } from "../rng";
import { DataStore, JSON_FETCH_STALL_MS } from "./DataStore";
import { normalizeAdventureEncounters } from "./normalizeAdventureEncounters";
import { normalizeDayActivities } from "./normalizeDayActivities";
import { normalizeDayRewardProfiles } from "./normalizeDayRewardProfiles";
import { normalizeItems } from "./normalizeItems";
import { normalizeLoot } from "./normalizeLoot";
import { normalizeQuests } from "./normalizeQuests";

const dataDir = path.join(process.cwd(), "public/data");

function readJson(name: string): unknown {
  return JSON.parse(readFileSync(path.join(dataDir, name), "utf8"));
}

function expectFiniteNumber(value: unknown, label: string): void {
  expect(typeof value, label).toBe("number");
  expect(Number.isFinite(value as number), label).toBe(true);
}

function rewardLootTableIds(
  rewards: readonly { kind: string; tableId?: unknown }[],
): string[] {
  return rewards.flatMap((reward) =>
    reward.kind === "loot" && typeof reward.tableId === "string"
      ? [reward.tableId]
      : [],
  );
}

describe("public data fixtures", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("enemies.json rows include required hp, speed, damage, and weight", () => {
    const enemies = readJson("enemies.json") as Record<
      string,
      {
        hp?: number;
        speedWu?: number;
        damage?: number;
        weight?: number;
        challengeRating?: number;
        bodyRadiusWu?: number;
      }
    >;
    for (const [id, row] of Object.entries(enemies)) {
      expectFiniteNumber(row.hp, `enemies.${id}.hp`);
      expectFiniteNumber(row.speedWu, `enemies.${id}.speedWu`);
      expectFiniteNumber(row.damage, `enemies.${id}.damage`);
      expectFiniteNumber(row.bodyRadiusWu, `enemies.${id}.bodyRadiusWu`);
      expectFiniteNumber(row.weight, `enemies.${id}.weight`);
      expect((row.weight as number) > 0, `enemies.${id}.weight > 0`).toBe(true);
      expectFiniteNumber(row.challengeRating, `enemies.${id}.challengeRating`);
      expect(
        (row.challengeRating as number) >= 0,
        `enemies.${id}.challengeRating >= 0`,
      ).toBe(true);
    }
  });

  it("enemies.json defines displayName for every type", () => {
    const enemies = readJson("enemies.json") as Record<
      string,
      { displayName: string }
    >;
    expect(Object.keys(enemies).length).toBeGreaterThan(0);
    for (const row of Object.values(enemies)) {
      expect(typeof row.displayName).toBe("string");
      expect(row.displayName.trim().length).toBeGreaterThan(0);
      expect(row.displayName).not.toMatch(/_/);
    }
  });

  it("melee player-chase behaviors define combat.melee.meleeChaseStandoffWu", () => {
    const enemies = readJson("enemies.json") as Record<
      string,
      {
        behavior: string;
        combat?: { melee?: { meleeChaseStandoffWu?: number } };
      }
    >;
    const chaseBehaviors = new Set([
      "meleeChaser",
      "bruiser",
      "wallSiege",
      "charger",
      "ward",
      "rangedHybrid",
    ]);
    for (const [id, row] of Object.entries(enemies)) {
      if (!chaseBehaviors.has(row.behavior)) continue;
      expectFiniteNumber(
        row.combat?.melee?.meleeChaseStandoffWu,
        `enemies.${id}.combat.melee.meleeChaseStandoffWu`,
      );
    }
  });

  it("ranged-only melee-activation behaviors omit per-enemy combat.melee", () => {
    const enemies = readJson("enemies.json") as Record<
      string,
      {
        behavior: string;
        combat?: { melee?: unknown };
      }
    >;
    const rangedOnly = new Set([
      "arrowRainArcher",
      "javelineer",
      "stationaryRanged",
      "lobber",
      "caster",
      "artillery",
    ]);
    for (const [id, row] of Object.entries(enemies)) {
      if (!rangedOnly.has(row.behavior)) continue;
      expect(row.combat?.melee, `enemies.${id}.combat.melee`).toBeUndefined();
    }
  });

  it("javelineer documents combat schema with kite band", () => {
    const enemies = readJson("enemies.json") as Record<
      string,
      {
        behavior: string;
        combat?: {
          javelineer?: { minRangeWu?: number; maxRangeWu?: number };
        };
      }
    >;
    const javelineer = enemies.javelineer;
    expect(javelineer?.behavior).toBe("javelineer");
    const kite = javelineer?.combat?.javelineer;
    expect(kite).toBeDefined();
    expectFiniteNumber(kite!.minRangeWu, "javelineer.minRangeWu");
    expectFiniteNumber(kite!.maxRangeWu, "javelineer.maxRangeWu");
  });

  it("arrow_rain_archer documents combat schema with arrowRain block", () => {
    const enemies = readJson("enemies.json") as Record<
      string,
      {
        behavior: string;
        combat?: { arrowRain?: { zoneRadiusWu?: number; maxTicks?: number } };
      }
    >;
    const archer = enemies.arrow_rain_archer;
    expect(archer?.behavior).toBe("arrowRainArcher");
    const rain = archer?.combat?.arrowRain;
    expect(rain).toBeDefined();
    expectFiniteNumber(rain!.zoneRadiusWu, "arrowRain.zoneRadiusWu");
    expectFiniteNumber(rain!.maxTicks, "arrowRain.maxTicks");
  });

  it("waves.json night 1 has groups", () => {
    const waves = readJson("waves.json") as Record<
      string,
      { rewardGold: number; groups: unknown[] }
    >;
    const wave1 = waves["1"];
    expect(wave1).toBeDefined();
    expectFiniteNumber(wave1!.rewardGold, "wave1.rewardGold");
    expect(Array.isArray(wave1!.groups)).toBe(true);
    expect(wave1!.groups.length).toBeGreaterThan(0);
  });

  it("spells.json lists MobileRPG catalog with defense castables", () => {
    const spells = readJson("spells.json") as {
      spells: Array<{
        id: string;
        onHit?: { rootMs?: number };
        castableInDefense: boolean;
        iconFile?: string;
        projectileTextureKey?: string;
        projectileFile?: string;
        blastTextureKey?: string;
        blastFile?: string;
      }>;
    };
    expect(spells.spells.length).toBeGreaterThan(0);
    const castable = spells.spells.filter((s) => s.castableInDefense);
    expect(castable.length).toBeGreaterThan(0);

    const iconDir = path.join(process.cwd(), "public/assets/spells/icons");
    const fxDir = path.join(process.cwd(), "public/assets/spells/fx");
    for (const s of spells.spells) {
      expect(s.iconFile).toBeTruthy();
      expect(s.iconFile).not.toMatch(/combat\/|generated|placeholder|stub/i);
      expect(
        existsSync(path.join(iconDir, s.iconFile!)),
        `${s.id} icon missing: ${s.iconFile}`,
      ).toBe(true);
      if (s.projectileTextureKey) {
        expect(s.projectileTextureKey).toMatch(/^fx_spell_/);
        expect(s.projectileTextureKey).not.toBe("fx_fire_bolt");
        expect(s.projectileFile).toBeTruthy();
        expect(existsSync(path.join(fxDir, s.projectileFile!))).toBe(true);
      }
      if (s.blastTextureKey) {
        expect(s.blastTextureKey).toMatch(/^fx_spell_/);
        expect(s.blastFile).toBeTruthy();
        expect(existsSync(path.join(fxDir, s.blastFile!))).toBe(true);
      }
    }
  });

  it("loads the icon of every shipped spell row", () => {
    const spells = readJson("spells.json") as {
      spells: Array<{ id: string; iconFile?: string }>;
    };
    // The loader scene runs before the spell data is fetched, so it loads a
    // hand-kept list: a row missing from it shows a blank icon in the pool and
    // the bar. Compare the key and the file, so a renamed file also fails.
    const loaded = new Map<string, string>(
      SPELL_ICON_ASSETS.map((a) => [a.key, a.file]),
    );
    const missing = spells.spells
      .filter((s) => loaded.get(spellIconTextureKey(s.id)) !== s.iconFile)
      .map((s) => `${s.id}: ${s.iconFile ?? "(no iconFile)"}`);
    expect(
      missing,
      "add the icon to SPELL_ICON_ASSETS in src/content/assets.ts",
    ).toEqual([]);
  });

  it("enemies.json rows define explicit wall combat (melee when required)", () => {
    const enemies = readJson("enemies.json") as Record<
      string,
      {
        behavior: string;
        combat: {
          wall: { damage: number; triggerRangeWu: number; hitRangeWu: number };
          melee?: { rangeWu: number; triggerRangeWu: number };
        };
      }
    >;
    const rangedOnly = new Set([
      "arrowRainArcher",
      "javelineer",
      "stationaryRanged",
      "lobber",
      "caster",
      "artillery",
    ]);
    for (const [id, row] of Object.entries(enemies)) {
      expectFiniteNumber(row.combat.wall.damage, `${id}.combat.wall.damage`);
      if (rangedOnly.has(row.behavior)) {
        expect(row.combat.melee, `${id}.combat.melee`).toBeUndefined();
        continue;
      }
      expectFiniteNumber(
        row.combat.melee!.rangeWu,
        `${id}.combat.melee.rangeWu`,
      );
      expectFiniteNumber(
        row.combat.melee!.triggerRangeWu,
        `${id}.combat.melee.triggerRangeWu`,
      );
    }
  });

  it("defense-maps.json defines default night-field layout", () => {
    const maps = readJson("defense-maps.json") as {
      defaultMapId: string;
      maps: { id: string; obstacles: unknown[] }[];
    };
    expect(typeof maps.defaultMapId).toBe("string");
    expect(maps.maps.some((m) => m.id === maps.defaultMapId)).toBe(true);
    const active = maps.maps.find((m) => m.id === maps.defaultMapId);
    expect(active).toBeDefined();
    expect(Array.isArray(active!.obstacles)).toBe(true);
  });

  it("hit-flash.json defines duration and family entries", () => {
    const hitFlash = readJson("hit-flash.json") as {
      durationMs: number;
      families: Record<
        string,
        {
          tint: number;
          mode: string;
          peakAlpha: number;
          colorFade: boolean;
          alphaFade: boolean;
          durationMs: number;
        }
      >;
    };
    expectFiniteNumber(hitFlash.durationMs, "hit-flash.durationMs");
    for (const family of PRESENTATION_FAMILIES) {
      const entry = hitFlash.families[family];
      expect(entry, `hit-flash.families.${family}`).toBeDefined();
      expectFiniteNumber(entry!.tint, `hit-flash.families.${family}.tint`);
      expect(["fill", "multiply"]).toContain(entry!.mode);
      expectFiniteNumber(
        entry!.peakAlpha,
        `hit-flash.families.${family}.peakAlpha`,
      );
      expect(typeof entry!.colorFade).toBe("boolean");
      expect(typeof entry!.alphaFade).toBe("boolean");
      expectFiniteNumber(
        entry!.durationMs,
        `hit-flash.families.${family}.durationMs`,
      );
    }
  });

  it("presentation tables cover exactly the taxonomy families", () => {
    const hitFlash = readJson("hit-flash.json") as {
      families: Record<string, unknown>;
    };
    expect(Object.keys(hitFlash.families).sort()).toEqual(
      [...PRESENTATION_FAMILIES].sort(),
    );
    const damageNumbers = readJson("damage-numbers.json") as {
      styles: Record<string, unknown>;
    };
    expect(Object.keys(damageNumbers.styles).sort()).toEqual(
      [...DAMAGE_NUMBER_KINDS].sort(),
    );
  });

  it("entity-physics and enemy-ai json load", () => {
    const physics = readJson("entity-physics.json") as {
      enemyPathClearanceMarginWu: number;
      staticObstacleNavClearanceWu: number;
      knockbackVelocityCapMult: number;
    };
    const ai = readJson("enemy-ai.json") as { playerAggroRadiusWu: number };
    expectFiniteNumber(
      physics.enemyPathClearanceMarginWu,
      "entity-physics.enemyPathClearanceMarginWu",
    );
    expectFiniteNumber(
      physics.staticObstacleNavClearanceWu,
      "entity-physics.staticObstacleNavClearanceWu",
    );
    expectFiniteNumber(
      physics.knockbackVelocityCapMult,
      "entity-physics.knockbackVelocityCapMult",
    );
    expectFiniteNumber(ai.playerAggroRadiusWu, "enemyAi.playerAggroRadiusWu");
  });

  it("player.json defines moveSpeedWu and endless panel seed", () => {
    const player = readJson("player.json") as {
      moveSpeedWu: number;
      bodyRadiusWu: number;
      endlessPanelDefaultConcurrent: number;
    };
    expectFiniteNumber(player.moveSpeedWu, "player.moveSpeedWu");
    expectFiniteNumber(player.bodyRadiusWu, "player.bodyRadiusWu");
    expectFiniteNumber(
      player.endlessPanelDefaultConcurrent,
      "player.endlessPanelDefaultConcurrent",
    );
  });

  it("buildings.json defines wall costs", () => {
    const buildings = readJson("buildings.json") as Record<
      string,
      { maxLevel: number; costByLevel: number[] }
    >;
    const wall = buildings.wall;
    expect(wall).toBeDefined();
    expectFiniteNumber(wall!.maxLevel, "wall.maxLevel");
    expect(Array.isArray(wall!.costByLevel)).toBe(true);
    expect(wall!.costByLevel.length).toBeGreaterThan(0);
    expectFiniteNumber(wall!.costByLevel[0], "wall.costByLevel[0]");
  });

  it("ships every loot table referenced by encounter and reward data", () => {
    const loot = normalizeLoot(readJson("loot.json"));
    const catalog = normalizeItems(readJson("items.json"));
    const encounters = normalizeAdventureEncounters(
      readJson("adventure_encounters.json"),
    );
    const activities = normalizeDayActivities(readJson("day_activities.json"));
    const profiles = normalizeDayRewardProfiles(
      readJson("day_reward_profiles.json"),
    );
    const quests = normalizeQuests(readJson("quests.json"));
    const encounterLines = encounters.encounters.flatMap((encounter) => [
      ...(encounter.chests ?? []).map((chest) => chest.loot),
      ...(encounter.lootOnComplete ? [encounter.lootOnComplete] : []),
    ]);
    const tableIds = new Set([
      ...encounterLines.map((line) => line.tableId),
      ...activities.activities.flatMap((activity) =>
        rewardLootTableIds(activity.rewards),
      ),
      ...profiles.profiles.flatMap((profile) =>
        profile.bands.flatMap((band) => rewardLootTableIds(band.rewards)),
      ),
      ...quests.quests.flatMap((quest) =>
        quest.steps.flatMap((step) => rewardLootTableIds(step.rewards)),
      ),
    ]);
    expect(tableIds.size).toBeGreaterThan(0);
    for (const tableId of tableIds) {
      const result = rollEncounterLootLine(
        { tableId, rolls: 1, level: 8 },
        { catalog, loot, rng: createRng(1) },
      );
      expect(result.drops.length, tableId).toBeGreaterThan(0);
    }
    for (const line of encounterLines) {
      const result = rollEncounterLootLine(line, {
        catalog,
        loot,
        rng: createRng(1),
      });
      expect(result.drops.length, line.tableId).toBeGreaterThan(0);
    }
  });
});

describe("DataStore.loadTownBoot", () => {
  it("loads town json only", async () => {
    const store = new DataStore();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string | URL | Request) => {
        const href = typeof url === "string" ? url : url.toString();
        const name = href.split("/").pop() ?? "";
        const body = readFileSync(path.join(dataDir, name), "utf8");
        return new Response(body, { status: 200 });
      }),
    );
    await store.loadTownBoot("https://example.test/");
    expect(store.buildings.wall).toBeDefined();
    expect(store.townBuildings).toBeTruthy();
    // G0 proof: every daytime stub file parses during Boot.
    expect(store.adventureMaps.maps).not.toHaveLength(0);
    expect(store.adventureRoutes.routes).not.toHaveLength(0);
    expect(store.adventureEncounters.encounters).not.toHaveLength(0);
    expect(store.adventureRandomEvents.events).not.toHaveLength(0);
    expect(store.dayRewardProfiles.profiles).not.toHaveLength(0);
    expect(store.quests.quests).not.toHaveLength(0);
    expect(store.nightBuffs.buffs).not.toHaveLength(0);
    expect(store.townMaterials.materials).not.toHaveLength(0);
    expect(store.allies.allies).not.toHaveLength(0);
    expect(store.dayShops.shops).not.toHaveLength(0);
    expect(store.permanents.permanents).not.toHaveLength(0);
    expect(store.talents.trees.map((t) => t.id)).toEqual([
      "blade",
      "destruction",
      "bonechoir",
      "kairos",
      "wager",
      "survivor",
      "defender",
    ]);
    expect(store.defenseDataReady).toBe(false);
    expect(Object.keys(store.enemies)).toHaveLength(0);
    expect(store.getDayDefenseEncounter("reverse_siege_raid")?.id).toBe(
      "reverse_siege_raid",
    );
    expect(store.getDayDefenseEncounter("reverse_siege_press")?.id).toBe(
      "reverse_siege_press",
    );
    expect(store.getDayDefenseEncounter("missing")).toBeUndefined();
    vi.unstubAllGlobals();
  });

  it("returns no day defense encounter before town boot", () => {
    const store = new DataStore();
    expect(store.getDayDefenseEncounter("reverse_siege_raid")).toBeUndefined();
  });

  it("rejects a malformed daytime stub file at Boot", async () => {
    const store = new DataStore();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string | URL | Request) => {
        const href = typeof url === "string" ? url : url.toString();
        const name = href.split("/").pop() ?? "";
        const body =
          name === "adventure-maps.json"
            ? JSON.stringify({ maps: "bad" })
            : readFileSync(path.join(dataDir, name), "utf8");
        return new Response(body, { status: 200 });
      }),
    );
    await expect(store.loadTownBoot("https://example.test/")).rejects.toThrow(
      /Missing or invalid array at adventure_maps\.maps/,
    );
    vi.unstubAllGlobals();
  });
});

describe("DataStore.loadAll", () => {
  it("loads json via mocked fetch", async () => {
    const store = new DataStore();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string | URL | Request) => {
        const href = typeof url === "string" ? url : url.toString();
        const name = href.split("/").pop() ?? "";
        const body = readFileSync(path.join(dataDir, name), "utf8");
        return new Response(body, { status: 200 });
      }),
    );
    await store.loadAll("https://example.test/");
    expect(store.enemies.grunt).toBeDefined();
    expect(store.getWaveForNight(1)?.groups.length).toBeGreaterThan(0);
    expect(store.buildings.wall).toBeDefined();
    expect(store.spells.length).toBeGreaterThan(0);
    expect(tuning("spellInput").groundTapAutoCastSpellIds).toEqual(
      deriveGroundTapAutoCastSpellIds(store.spells),
    );
    expect(typeof store.player.moveSpeedWu).toBe("number");
    vi.unstubAllGlobals();
  });
});

describe("DataStore wave lookup and prefetch", () => {
  it("picks the latest wave at or below the night, ignoring non-numeric keys", () => {
    const store = new DataStore();
    store.waves = {
      x: { rewardGold: 1, groups: [] },
      "2": {
        rewardGold: 2,
        groups: [{ enemyId: "grunt", count: 1, atMs: 0, intervalMs: 0 }],
      },
      "5": { rewardGold: 5, groups: [] },
    };
    expect(store.getWaveForNight(2)?.rewardGold).toBe(2);
    expect(store.getWaveForNight(4)?.rewardGold).toBe(2);
    expect(store.getWaveForNight(9)?.rewardGold).toBe(5);
    expect(store.getWaveForNight(1)?.rewardGold).toBeUndefined();
  });

  it("dedupes defense data loads and retries after a failure", async () => {
    const store = new DataStore();
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        calls += 1;
        return new Response("nope", { status: 500 });
      }),
    );
    const first = store.ensureDefenseDataLoaded("/data/");
    const second = store.ensureDefenseDataLoaded("/data/");
    expect(first).toBe(second);
    await expect(first).rejects.toThrow(/Failed to load/);
    expect(calls).toBeGreaterThan(0);

    // After failure the promise is cleared; a ready store short-circuits.
    store.defenseDataReady = true;
    await expect(store.ensureDefenseDataLoaded()).resolves.toBeUndefined();
    store.resetDefenseDataForTests();
    expect(store.defenseDataReady).toBe(false);
    vi.unstubAllGlobals();
  });

  it("retries a request that fails transiently instead of failing the boot", async () => {
    const store = new DataStore();
    let failedOnce = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        if (!failedOnce) {
          failedOnce = true;
          return new Response("busy", { status: 503 });
        }
        const url = String(input);
        const leaf = url.slice(url.lastIndexOf("/") + 1);
        const name = leaf.split("?")[0] ?? leaf;
        return new Response(readFileSync(path.join(dataDir, name), "utf8"));
      }),
    );
    await expect(store.loadTownBoot("/")).resolves.toBeUndefined();
    vi.unstubAllGlobals();
  });

  it("retries after a dropped fetch and surfaces a typed error when retries exhaust", async () => {
    vi.useFakeTimers();
    const store = new DataStore();
    let attempts = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        attempts += 1;
        throw "network down";
      }),
    );
    const boot = store.loadTownBoot("/data/");
    const settled = boot.then(
      () => "ok" as const,
      (err: unknown) => err,
    );
    await vi.runAllTimersAsync();
    const err = await settled;
    expect(err).toBeInstanceOf(Error);
    expect(String(err)).toMatch(/network down|Failed to load/);
    expect(attempts).toBeGreaterThanOrEqual(3);
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("aborts a request that never answers and retries it", async () => {
    vi.useFakeTimers();
    const store = new DataStore();
    const signals: AbortSignal[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string, init?: { signal?: AbortSignal }) => {
        const signal = init?.signal;
        if (signal) signals.push(signal);
        return new Promise<Response>((_resolve, reject) => {
          signal?.addEventListener("abort", () =>
            reject(new DOMException("aborted", "AbortError")),
          );
        });
      }),
    );
    const loaded = store.ensureDefenseDataLoaded("/data/");
    const settled = loaded.then(
      () => "ok" as const,
      (err: unknown) => err,
    );
    // A tab that slept keeps the request pending: no error, no body.
    await vi.advanceTimersByTimeAsync(JSON_FETCH_STALL_MS * 3 + 2_000);
    const err = await settled;
    expect(err).toBeInstanceOf(Error);
    expect(String(err)).toMatch(/Timed out loading/);
    expect(signals.length).toBeGreaterThanOrEqual(3);
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
});
