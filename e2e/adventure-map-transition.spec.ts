import { expect, test } from "@playwright/test";
import { commitMistHuntFromPlanner } from "./helpers/adventure";
import { gotoE2E } from "./helpers/game";

test("walking into a map exit transitions to the linked map and preserves player HP", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await gotoE2E(page);
  await page.evaluate(() => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    api?.setSave({
      night: 6,
      gold: 500,
      day: { segment: "morning", spent: [] },
      player: { hp: 1000, hpMax: 1000 },
    });
    api?.setGodMode(true);
  });

  await commitMistHuntFromPlanner(page);

  // Switch to adv-hamlet-gate (which links to adv-lost-hamlet) and damage hero slightly
  await page.evaluate(() => {
    const game = (
      window as unknown as {
        __DEFENSEGAME_GAME__?: {
          scene?: { getScene: (k: string) => unknown };
          registry?: { get: (k: string) => unknown };
        };
      }
    ).__DEFENSEGAME_GAME__;
    const scene = game?.scene?.getScene("Adventure") as {
      boot: Record<string, unknown>;
      scene: { restart: (d: unknown) => void };
    };
    const store = game?.registry?.get("dataStore") as {
      adventureMaps: { maps: Array<{ id: string; locationLabel: string }> };
    };
    const gate = store.adventureMaps.maps.find(
      (m) => m.id === "adv-hamlet-gate",
    );
    if (!gate) throw new Error("adv-hamlet-gate missing");
    scene.scene.restart({
      ...scene.boot,
      map: gate,
      locationLabel: gate.locationLabel,
      playerHp: 777,
    });
  });

  await page.waitForFunction(() => {
    const scene = (
      window as unknown as {
        __DEFENSEGAME_GAME__?: {
          scene?: { getScene: (k: string) => unknown };
          registry?: { get: (k: string) => unknown };
        };
      }
    ).__DEFENSEGAME_GAME__?.scene?.getScene("Adventure") as {
      sys?: { isActive: () => boolean };
      boot?: { map?: { id: string } };
      stage?: { player?: { sprite?: unknown } };
    } | null;
    return (
      scene?.sys?.isActive() &&
      scene?.boot?.map?.id === "adv-hamlet-gate" &&
      Boolean(scene?.stage?.player?.sprite)
    );
  });

  // Dismiss intro card and move hero into the north exit to Cinderford Forum
  await page.mouse.click(270, 480);
  await page.evaluate(() => {
    const scene = (
      window as unknown as {
        __DEFENSEGAME_GAME__?: {
          scene?: { getScene: (k: string) => unknown };
          registry?: { get: (k: string) => unknown };
        };
      }
    ).__DEFENSEGAME_GAME__?.scene?.getScene("Adventure") as {
      boot: {
        map: {
          size: { cols: number; rows: number };
          exits: Array<{ x: number; y: number }>;
        };
      };
      stage: {
        player: { sprite: { setPosition: (x: number, y: number) => void } };
      };
    };
    const { cols, rows } = scene.boot.map.size;
    const w = cols * 32;
    const h = rows * 32;
    const worldX = 24 + (492 - w) / 2;
    const worldY = 164 + (672 - h) / 2;
    const exit = scene.boot.map.exits[0]!;
    scene.stage.player.sprite.setPosition(
      worldX + exit.x * w,
      worldY + exit.y * h,
    );
  });

  // Wait for fade-out and transition to adv-lost-hamlet
  await page.waitForFunction(
    () => {
      const scene = (
        window as unknown as {
          __DEFENSEGAME_GAME__?: {
            scene?: { getScene: (k: string) => unknown };
            registry?: { get: (k: string) => unknown };
          };
        }
      ).__DEFENSEGAME_GAME__?.scene?.getScene("Adventure") as {
        sys?: { isActive: () => boolean };
        boot?: { map?: { id: string } };
        stage?: { playerHp?: number };
      } | null;
      return (
        scene?.sys?.isActive() &&
        scene?.boot?.map?.id === "adv-lost-hamlet" &&
        typeof scene?.stage?.playerHp === "number"
      );
    },
    null,
    { timeout: 15_000 },
  );

  const after = await page.evaluate(() => {
    const scene = (
      window as unknown as {
        __DEFENSEGAME_GAME__?: {
          scene?: { getScene: (k: string) => unknown };
          registry?: { get: (k: string) => unknown };
        };
      }
    ).__DEFENSEGAME_GAME__?.scene?.getScene("Adventure") as {
      boot: { map: { id: string } };
      stage: { playerHp: number };
    };
    return { mapId: scene.boot.map.id, playerHp: scene.stage.playerHp };
  });

  expect(after.mapId).toBe("adv-lost-hamlet");
  expect(after.playerHp).toBe(777);
});
