import { test, expect } from "@playwright/test";
import { gotoE2E, startDefense } from "./helpers/game";
import { tapGameButton } from "./helpers/touch";
import { writeProofArtifact } from "./helpers/artifacts";

const YARD = "town-building-town_special_gravewright_yard";

test.describe("Fortify (Gravewright's Yard)", () => {
  // Every tap through the real UI costs several protocol round trips, and each
  // round trip waits on the renderer, which software WebGL on a loaded CI runner
  // makes slow. One chain that did all of this (about 12 UI taps, 80 round trips,
  // four screenshots and a night start) took ~11 s unloaded but ~70 s with the
  // shard's workers competing for the same cores, close to the 90 s test limit.
  // So the chain is split in two tests that each own a budget, and only the taps
  // that exercise a button go through the UI: the API-only checks between them
  // run in one in-page call instead of one round trip each.
  test("build the Yard: every palette type places, refused tiles add nothing", async ({
    page,
  }) => {
    // Rocks come from the original night-field map; the default is open.
    await gotoE2E(page, { mapId: "night-field" });
    await page.evaluate(() =>
      window.__DEFENSEGAME_E2E__?.api?.setSave({
        night: 3,
        gold: 600,
        buildings: { yard: 3 },
      }),
    );
    writeProofArtifact(
      "fortify-town.png",
      await page.screenshot({ type: "png" }),
    );

    await tapGameButton(page, YARD);
    await expect
      .poll(
        () =>
          page.evaluate(
            () => window.__DEFENSEGAME_E2E__?.api?.fortifyState()?.yardLevel,
          ),
        { timeout: 20_000 },
      )
      .toBe(3);

    await tapGameButton(page, "palette:palisade");
    // Unbuildable ground is marked, and the ghost explains a blocked tile
    // (the rock at tile 4,8 reserves 3-5 x 7-9). Everything between the palette
    // taps only reads or drives the e2e API, so it runs in a single call.
    const palisades = await page.evaluate(() => {
      const api = window.__DEFENSEGAME_E2E__?.api;
      if (!api) throw new Error("e2e api missing");
      const blockedTiles = api.fortifyState()?.blockedTiles ?? 0;
      api.fortifyHoverTile(5, 7);
      const rockGhost = api.fortifyState()?.ghost;
      api.fortifyHoverTile(1, 6);
      const openGhost = api.fortifyState()?.ghost;
      for (const x of [0, 1, 2, 6, 7]) api.fortifyTapTile(x, 8);
      const beforeRockTap = api.fortifyState()?.structures.length ?? 0;
      api.fortifyTapTile(3, 8);
      const afterRockTap = api.fortifyState()?.structures.length ?? 0;
      return {
        blockedTiles,
        rockGhost,
        openGhost,
        beforeRockTap,
        afterRockTap,
      };
    });
    expect(palisades.blockedTiles).toBeGreaterThan(0);
    expect(palisades.rockGhost).toMatchObject({
      problem: "rock",
      label: "Blocked by a rock",
    });
    expect(palisades.openGhost).toMatchObject({ problem: null });
    // The rock at 4,8 reserves 3-5 x 7-9, so its own tile is refused and adds
    // nothing. Every other tap above must land.
    expect(palisades.afterRockTap).toBe(palisades.beforeRockTap);

    // Every type the Yard 3 palette offers, the 2x2 siege engines included.
    for (const [type, tx, ty] of [
      ["spike_trap", 0, 11],
      ["tar_pit", 4, 12],
      ["powder_keg", 8, 11],
      ["arrow_turret", 2, 11],
      ["ballista", 6, 12],
      ["catapult", 0, 12],
    ] as const) {
      await tapGameButton(page, `palette:${type}`);
      await page.evaluate(
        ({ x, y }) => window.__DEFENSEGAME_E2E__?.api?.fortifyTapTile(x, y),
        { x: tx, y: ty },
      );
    }
    const placements = await page.evaluate(
      () => window.__DEFENSEGAME_E2E__?.api?.fortifyState()?.structures ?? [],
    );
    // 5 palisades and 6 other types, and no tile may be silently refused.
    expect(placements.length).toBe(11);
    expect(placements.find((s) => s.typeId === "catapult")).toMatchObject({
      tileX: 0,
      tileY: 12,
      level: 1,
    });
    // The hero's clearing refuses an armed turret, and the tap adds nothing.
    await tapGameButton(page, "palette:arrow_turret");
    const clearing = await page.evaluate(() => {
      const api = window.__DEFENSEGAME_E2E__?.api;
      if (!api) throw new Error("e2e api missing");
      api.fortifyHoverTile(4, 10);
      const ghost = api.fortifyState()?.ghost;
      api.fortifyTapTile(4, 10);
      const built = api.fortifyState()?.structures.length ?? 0;
      api.fortifyArm(null);
      return { ghost, built };
    });
    expect(clearing.ghost).toMatchObject({
      problem: "heroClearing",
      label: "Keep the hero's spot clear",
    });
    expect(clearing.built).toBe(placements.length);
    writeProofArtifact(
      "fortify-screen.png",
      await page.screenshot({ type: "png" }),
    );
  });

  test("upgrade a palisade and the catapult, then they stand in the night", async ({
    page,
  }) => {
    await gotoE2E(page, { mapId: "night-field" });
    await page.evaluate(() =>
      window.__DEFENSEGAME_E2E__?.api?.setSave({
        night: 3,
        gold: 600,
        buildings: { yard: 3 },
      }),
    );
    await tapGameButton(page, YARD);
    await expect
      .poll(
        () =>
          page.evaluate(
            () => window.__DEFENSEGAME_E2E__?.api?.fortifyState()?.yardLevel,
          ),
        { timeout: 20_000 },
      )
      .toBe(3);

    // Lay the base out through the e2e API: the placement UI has its own test
    // above, this one is about upgrading and about what the night keeps.
    const placed = await page.evaluate(() => {
      const api = window.__DEFENSEGAME_E2E__?.api;
      if (!api) throw new Error("e2e api missing");
      for (const [type, x, y] of [
        ["palisade", 1, 8],
        ["arrow_turret", 2, 11],
        ["ballista", 6, 12],
        ["catapult", 0, 12],
      ] as const) {
        api.fortifyArm(type);
        api.fortifyTapTile(x, y);
      }
      api.fortifyArm(null);
      return api.fortifyState()?.structures.length ?? 0;
    });
    expect(placed).toBe(4);

    // Select a palisade and buy its next tier (Yard L2+ allows tier 2).
    await page.evaluate(() =>
      window.__DEFENSEGAME_E2E__?.api?.fortifyTapTile(1, 8),
    );
    await tapGameButton(page, "upgrade");
    const upgraded = await page.evaluate(() =>
      window.__DEFENSEGAME_E2E__?.api
        ?.fortifyState()
        ?.structures.find((s) => s.tileX === 1 && s.tileY === 8),
    );
    expect(upgraded?.level).toBe(2);

    // Select the catapult and buy its next tier: the trebuchet.
    await page.evaluate(() =>
      window.__DEFENSEGAME_E2E__?.api?.fortifyTapTile(0, 12),
    );
    await tapGameButton(page, "upgrade");
    const trebuchet = await page.evaluate(() =>
      window.__DEFENSEGAME_E2E__?.api
        ?.fortifyState()
        ?.structures.find((s) => s.typeId === "catapult"),
    );
    expect(trebuchet?.level).toBe(2);
    writeProofArtifact(
      "fortify-upgrade.png",
      await page.screenshot({ type: "png" }),
    );

    await tapGameButton(page, "close");
    await expect
      .poll(() =>
        page.evaluate(() => window.__DEFENSEGAME_E2E__?.api?.fortifyState()),
      )
      .toBeNull();

    await startDefense(page);
    const states = await page.evaluate(
      () => window.__DEFENSEGAME_E2E__?.api?.defenseStructureStates() ?? [],
    );
    expect(states.length).toBe(placed);
    expect(states.map((s) => s.typeId)).toEqual(
      expect.arrayContaining(["arrow_turret", "ballista", "catapult"]),
    );
    // The trebuchet stands in the night at the tier it was bought at.
    expect(states.find((s) => s.typeId === "catapult")).toMatchObject({
      level: 2,
      alive: true,
    });
    await page.waitForTimeout(500);
    writeProofArtifact(
      "fortify-night.png",
      await page.screenshot({ type: "png" }),
    );
  });

  test("Yard 1: one palisade lands and its tier 2 stays locked", async ({
    page,
  }) => {
    await gotoE2E(page, { mapId: "night-field" });
    await page.evaluate(() =>
      window.__DEFENSEGAME_E2E__?.api?.setSave({
        night: 3,
        gold: 300,
        buildings: { yard: 1 },
      }),
    );
    await tapGameButton(page, YARD);
    await expect
      .poll(
        () =>
          page.evaluate(
            () => window.__DEFENSEGAME_E2E__?.api?.fortifyState()?.yardLevel,
          ),
        { timeout: 20_000 },
      )
      .toBe(1);

    const structures = () =>
      page.evaluate(
        () => window.__DEFENSEGAME_E2E__?.api?.fortifyState()?.structures ?? [],
      );
    await tapGameButton(page, "palette:palisade");
    await page.evaluate(() =>
      window.__DEFENSEGAME_E2E__?.api?.fortifyTapTile(3, 6),
    );
    // A refused tap here must fail, not leave the Yard 1 base empty.
    expect(await structures()).toMatchObject([
      { typeId: "palisade", tileX: 3, tileY: 6, level: 1 },
    ]);

    // Select it: the upgrade card shows, but Yard 1 caps the tier at 1.
    await page.evaluate(() =>
      window.__DEFENSEGAME_E2E__?.api?.fortifyTapTile(3, 6),
    );
    await tapGameButton(page, "upgrade");
    const upgraded = await page.evaluate(() =>
      window.__DEFENSEGAME_E2E__?.api
        ?.fortifyState()
        ?.structures.find((s) => s.tileX === 3 && s.tileY === 6),
    );
    expect(upgraded?.level).toBe(1);
  });
});
