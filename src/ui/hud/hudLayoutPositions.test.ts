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
  townBottomBarTop,
  townBottomContentLeft,
  townBottomContentRight,
  townBottomInset,
  townGearButtonPosition,
  townGrowthBarY,
  townLevelRowY,
  townMenuRowBaseline,
  townPlateBottomLimit,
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

  it("hangs Debug, Talents and Gear off the bar's one row baseline", () => {
    const debug = debugButtonPosition(scene, safe);
    const talents = townTalentsButtonPosition(scene, safe);
    const gear = townGearButtonPosition(scene, safe);
    const { height, debugSize, gearWidth, talentsWidth, gap } =
      TOWN_MENU_BUTTON;
    const baseline = townMenuRowBaseline(GAME.height, safe);
    // Bottom-aligned: each box's art ends on the one anchor, so box heights
    // cannot push the row around.
    expect(debug.y + debugSize / 2).toBe(baseline);
    expect(talents.y + height / 2).toBe(baseline);
    expect(gear.y + height / 2).toBe(baseline);
    expect(talents.y).toBe(gear.y);
    const talentsRight = talents.x + talentsWidth / 2;
    const gearLeft = gear.x - gearWidth / 2;
    expect(gearLeft - talentsRight).toBe(gap);
    expect(debug.x).toBeLessThan(talents.x);
    expect(talents.x).toBeLessThan(gear.x);

    // The anchor sits 22 px above the bar's bottom edge (16 px art cap, 2 px
    // silver rail, 4 px of air), and the art's top edge stays clear of the
    // town-level growth bar.
    expect(baseline).toBe(GAME.height - 22);
    const growthBarBottom = townGrowthBarY(GAME.height, safe) + 12;
    expect(talents.y - height / 2).toBeGreaterThanOrEqual(growthBarBottom);
    // 4 px after the well's inner vertical trim (x 22).
    expect(debug.x - debugSize / 2).toBe(27);
    // 4 px before the matching right trim (x 516–517); plate art ends 1 px inside the hit box.
    expect(gear.x + gearWidth / 2).toBe(GAME.width - 28);
  });

  it("keeps the row seated in the bar above a home-indicator inset", () => {
    const inset = { ...safe, bottom: 34 };
    const shift = townBottomInset(inset);
    const baseline = townMenuRowBaseline(GAME.height, safe);
    const seatedBaseline = townMenuRowBaseline(GAME.height, inset);
    // 34 CSS px at the 390×844 design pass is 48 canvas px, and the bar art
    // moves with it, so the row keeps its clearance inside the well.
    expect(shift).toBe(48);
    expect(townBottomBarTop(GAME.height, inset)).toBe(
      GAME.height - shift - TOWN_BOTTOM_BAR_H,
    );
    expect(seatedBaseline).toBe(baseline - shift);
    const gear = townGearButtonPosition(scene, inset);
    expect(gear.y + TOWN_MENU_BUTTON.height / 2).toBe(seatedBaseline);
  });

  it("keeps name plates above the bar as the inset lifts it", () => {
    // At rest the lowest plot (Gravewright's Yard, plate anchor y 1004, box 44
    // px tall) ends 4 px above the bar, so the limit leaves it where it is.
    expect(townPlateBottomLimit(GAME.height, safe)).toBe(1048);
    expect(townPlateBottomLimit(GAME.height, safe)).toBe(
      townBottomBarTop(GAME.height, safe) - 4,
    );
    // A 34 px home indicator moves the bar 48 canvas px up, over that plate:
    // the limit has to move with it or the Yard draws and taps under the bar.
    const inset = { ...safe, bottom: 34 };
    expect(townPlateBottomLimit(GAME.height, inset)).toBe(1000);
    expect(townPlateBottomLimit(GAME.height, inset)).toBe(
      townBottomBarTop(GAME.height, inset) - 4,
    );
  });

  it("keeps the town level line and growth bar inside the bottom bar", () => {
    // The bar's ornamental top cap is not content space: the level line's text
    // box (27 px around an 18 px line) starts below it, and the growth bar sits
    // under the line but above the menu buttons.
    const innerTop =
      townBottomBarTop(GAME.height, safe) + TOWN_BOTTOM_BAR_TOP_CAP;
    const lvY = townLevelRowY(GAME.height, safe);
    expect(lvY - 27 / 2).toBeGreaterThan(innerTop);
    expect(townGrowthBarY(GAME.height, safe)).toBeGreaterThan(lvY + 27 / 2);
    expect(townGrowthBarY(GAME.height, safe) + 12).toBeLessThan(
      townGearButtonPosition(scene, safe).y - TOWN_MENU_BUTTON.height / 2,
    );

    // Horizontally the line and the bar sit in the art's dark panel (x 23–513),
    // level with the outer buttons: they start over the Debug cog and end under
    // the Gear plate, clear of the silver side trim (x 21–22 / 514–517).
    const left = townBottomContentLeft(safe);
    const right = townBottomContentRight(GAME.width, safe);
    expect(left).toBe(27);
    expect(right).toBe(GAME.width - 28);
    expect(left).toBeGreaterThan(23);
    expect(right).toBeLessThan(513);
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
