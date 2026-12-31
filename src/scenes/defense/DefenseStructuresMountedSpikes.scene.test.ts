import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { DefenseScene } from "../DefenseScene";
import { createDefenseSceneE2eHost } from "./DefenseSceneE2EHost";
import { registerDefenseSceneE2eHostFactory } from "./defenseSceneE2eHook";
import { DefenseStructures } from "./DefenseStructures";
import type { PlacedStructure } from "../../structures/structureTypes";
import { createStructureRuntimes } from "../../structures/structureRuntime";
import { getStructuresConfig } from "../../structures/structuresConfig";
import {
  bootToTown,
  seedMathRandom,
  type TownBoot,
} from "../../test/scene/townBoot";
import { startNightFromTown } from "../../test/scene/sceneFlow";

describe("wall-mounted spikes in a night (real Phaser)", {
  timeout: 60_000,
}, () => {
  let boot: TownBoot;
  let defense: DefenseScene;
  const cfg = () => getStructuresConfig();

  const placed = (
    uid: string,
    typeId: PlacedStructure["typeId"],
    tileX: number,
    tileY: number,
    anchorUid?: string,
  ): PlacedStructure => ({
    uid,
    typeId,
    tileX,
    tileY,
    level: 1,
    hp: cfg().types[typeId].levels[0]!.hp,
    ...(typeId === "spike_trap" ? { charges: 12 } : {}),
    ...(anchorUid === undefined ? {} : { anchorUid }),
  });

  const build = (list: PlacedStructure[]) => {
    const runtimes = createStructureRuntimes(cfg(), list, defense.registry);
    const structures = new DefenseStructures({
      scene: defense,
      runtimes,
      obstacleGroup: defense.run.obstacleGroup,
      obstacleBlockers: defense.run.obstacleBlockers,
      registerWorld: () => {},
      enemyBreachInfo: (() => ({})) as never,
      onSolidDestroyed: vi.fn(),
      persists: false,
    });
    return { runtimes, structures };
  };

  beforeAll(async () => {
    registerDefenseSceneE2eHostFactory(createDefenseSceneE2eHost);
    seedMathRandom(12);
    boot = await bootToTown();
    defense = await startNightFromTown(boot.h, boot.town);
  });

  afterAll(async () => {
    await boot?.teardown();
    registerDefenseSceneE2eHostFactory(null);
  });

  it("copies the anchor uid onto the spike runtime", () => {
    const runtimes = createStructureRuntimes(
      cfg(),
      [placed("w", "palisade", 2, 14), placed("s", "spike_trap", 2, 15, "w")],
      defense.registry,
    );
    expect(runtimes.find((r) => r.uid === "s")?.anchorUid).toBe("w");
    expect(runtimes.find((r) => r.uid === "w")?.anchorUid).toBeUndefined();
  });

  it("destroys the spikes mounted on a wall when the wall falls", () => {
    const { runtimes, structures } = build([
      placed("w", "palisade", 2, 14),
      placed("s1", "spike_trap", 2, 15, "w"),
      placed("s2", "spike_trap", 3, 14, "w"),
      placed("other", "palisade", 6, 14),
      placed("s3", "spike_trap", 6, 15, "other"),
      placed("loose", "spike_trap", 4, 12),
    ]);
    const alive = (uid: string) => runtimes.find((r) => r.uid === uid)!.alive;
    expect(alive("s1")).toBe(true);
    expect(structures.damage("w", 10_000)).toBe(true);
    expect(alive("w")).toBe(false);
    expect(alive("s1")).toBe(false);
    expect(alive("s2")).toBe(false);
    expect(runtimes.find((r) => r.uid === "s1")!.hp).toBe(0);
    expect(alive("s3")).toBe(true);
    expect(alive("loose")).toBe(true);
    expect(alive("other")).toBe(true);
    const ends = structures.endStates();
    expect(ends.find((e) => e.uid === "s1")?.alive).toBe(false);
    // Breaking the wall again, or a spike whose entry is gone, changes nothing.
    structures.damage("other", 10_000);
    expect(alive("s3")).toBe(false);
  });

  it("a spike already broken stays broken when its wall falls", () => {
    const { runtimes, structures } = build([
      placed("w", "wall", 2, 14),
      { ...placed("s", "spike_trap", 2, 15, "w"), ruined: true },
    ]);
    const spike = runtimes.find((r) => r.uid === "s")!;
    expect(spike.alive).toBe(false);
    structures.damage("w", 10_000);
    expect(spike.alive).toBe(false);
  });
});
