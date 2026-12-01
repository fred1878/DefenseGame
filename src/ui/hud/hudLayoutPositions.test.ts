import { describe, expect, it } from "vitest";
import { GAME } from "../../config";
import { DEFENSE_SPELL_BAR } from "../../config/spellBar";
import {
  buildCombatStickUiMask,
  combatChromeLayout,
  combatDebugButtonPosition,
  spellBarSlotCenter,
} from "./defenseHudLayout";
import {
  debugButtonPosition,
  TOWN_BOTTOM_BAR_H,
  TOWN_BOTTOM_BAR_TOP_CAP,
  TOWN_MENU_BUTTON,
  townBottomWellBottom,
  townGearButtonPosition,
  townGrowthBarY,
  townLevelRowY,
  townTalentsButtonPosition,
} from "./townHudLayout";

function mockScene(width = GAME.width, height = GAME.height): Phaser.Scene {
  return { scale: { width, height } } as Phaser.Scene;
}

describe("hud layout positions", () => {
  const safe = { top: 0, right: 0, bottom: 0, left: 0 };
  const scene = mockScene();

  it("places the town debug button in the bottom-left", () => {
    const pos = debugButtonPosition(scene, safe);
    expect(pos.x).toBeGreaterThan(0);
    expect(pos.x).toBeLessThan(GAME.width / 2);
    expect(pos.y).toBeGreaterThan(GAME.height / 2);
  });

  it("aligns Debug, Talents and Gear on one baseline with even spacing", () => {
    const debug = debugButtonPosition(scene, safe);
    const talents = townTalentsButtonPosition(scene, safe);
    const gear = townGearButtonPosition(scene, safe);
    const { height, debugSize, gearWidth, talentsWidth, gap } =
      TOWN_MENU_BUTTON;
    const debugBottom = debug.y + debugSize / 2;
    const talentsBottom = talents.y + height / 2;
    const gearBottom = gear.y + height / 2;
    expect(debugBottom).toBe(gearBottom);
    expect(talentsBottom).toBe(gearBottom);
    expect(talents.y).toBe(gear.y);
    const talentsRight = talents.x + talentsWidth / 2;
    const gearLeft = gear.x - gearWidth / 2;
    expect(gearLeft - talentsRight).toBe(gap);
    expect(debug.x).toBeLessThan(talents.x);
    expect(talents.x).toBeLessThan(gear.x);

    // The art ends a 4 px gap above the well's inner silver rail, and the art's
    // top edge stays clear of the town-level growth bar.
    const wellBottom = townBottomWellBottom(GAME.height);
    expect(wellBottom).toBe(GAME.height - 18);
    expect(wellBottom - gearBottom).toBe(TOWN_MENU_BUTTON.wellGap);
    const growthBarBottom = townGrowthBarY(GAME.height) + 12;
    expect(talents.y - height / 2).toBeGreaterThanOrEqual(growthBarBottom);
    // 4 px after the well's inner vertical trim (x 22).
    expect(debug.x - debugSize / 2).toBe(27);
    // 4 px before the matching right trim (x 516–517); plate art ends 1 px inside the hit box.
    expect(gear.x + gearWidth / 2).toBe(GAME.width - 28);
  });

  it("keeps the town level line and growth bar inside the bottom bar", () => {
    // The bar's ornamental top cap is not content space: the level line's text
    // box (27 px around an 18 px line) starts below it, and the growth bar sits
    // under the line but above the menu buttons.
    const innerTop = GAME.height - TOWN_BOTTOM_BAR_H + TOWN_BOTTOM_BAR_TOP_CAP;
    const lvY = townLevelRowY(GAME.height);
    expect(lvY - 27 / 2).toBeGreaterThan(innerTop);
    expect(townGrowthBarY(GAME.height)).toBeGreaterThan(lvY + 27 / 2);
    expect(townGrowthBarY(GAME.height) + 12).toBeLessThan(
      townGearButtonPosition(scene, safe).y - TOWN_MENU_BUTTON.height / 2,
    );
  });

  it("places the combat debug button from chrome", () => {
    const chrome = combatChromeLayout(scene, safe);
    const pos = combatDebugButtonPosition(scene, safe);
    expect(pos).toEqual({ x: chrome.debugX, y: chrome.debugY });
  });

  it("spaces spell bar slots across the grid", () => {
    const a = spellBarSlotCenter(scene, safe, 0, 48, 8, 8);
    const b = spellBarSlotCenter(scene, safe, 1, 48, 8, 8);
    expect(b.x).toBeGreaterThan(a.x);
    expect(b.y).toBe(a.y);
    const nextRow = spellBarSlotCenter(
      scene,
      safe,
      DEFENSE_SPELL_BAR.columnCount,
      48,
      8,
      8,
    );
    expect(nextRow.x).toBe(a.x);
    expect(nextRow.y).toBeGreaterThan(a.y);
  });

  it("masks the HUD band, bottom strip, and debug button", () => {
    const chrome = combatChromeLayout(scene, safe);
    const debug = {
      getBounds: () => ({ x: 400, y: 40, width: 40, height: 40 }),
    } as unknown as Phaser.GameObjects.Container;
    const mask = buildCombatStickUiMask(
      scene,
      chrome,
      { x: 0, y: 0, width: 10, height: 10 },
      debug,
    );
    expect(mask.length).toBe(3);
    expect(mask[0]?.height).toBe(chrome.hudBand);
    expect(mask[1]?.y).toBeLessThanOrEqual(chrome.bottomStrip.stripTop);
  });
});
