import { describe, expect, it, vi } from "vitest";
import { GAME } from "../../config";
import {
  combatChromeLayout,
  defensePlayAreaLayout,
  fpsDebugOverlayPosition,
  DEFENSE_BOTTOM_HUD_SHIFT_PX,
  DEFENSE_TOP_CHROME_TRIM_PX,
  bindViewportToScale,
  hudBandHeight,
  nightReturnButtonPosition,
  spellBarCenterY,
  spellBarSlotOrigin,
  expectedSpellBarCenterY,
  TOWN_HEADER_ICON,
  TOWN_NIGHT_COUNTER,
  TOWN_PURSE,
  TOWN_TOP_BAR_H,
  townFullscreenButtonPosition,
  townNightCounterLeft,
  townPursePosition,
  townStatusTextTopY,
  townStatusTextX,
  townStatusWrapWidth,
  townTitleY,
} from "./screenLayout";
import { hudTextPosition } from "../hud/defenseHudLayout";
import { DEFENSE_SPELL_BAR } from "../../config/spellBar";
import { defenseMinimapLayout } from "../hud/defenseMinimap";
import { scaleUiX } from "../../config/uiScale";

function mockScene(
  width = GAME.width,
  height = GAME.height,
): Parameters<typeof combatChromeLayout>[0] {
  return { scale: { width, height } } as Parameters<
    typeof combatChromeLayout
  >[0];
}

describe("screenLayout", () => {
  const scene = mockScene();
  const safe = { top: 0, right: 0, bottom: 0, left: 0 };

  it("hudBandHeight grows with safe top", () => {
    expect(hudBandHeight(20)).toBeGreaterThan(hudBandHeight(0));
  });

  it("defensePlayAreaLayout sits between HUD bands", () => {
    const play = defensePlayAreaLayout(scene, safe);
    const chrome = combatChromeLayout(scene, safe);
    expect(play.y).toBe(play.topBandBottom);
    expect(play.topBandBottom).toBe(
      chrome.hudBand - DEFENSE_TOP_CHROME_TRIM_PX,
    );
    expect(play.y).toBeLessThan(chrome.hudBand);
    expect(play.y + play.height).toBe(chrome.bottomStrip.stripTop);
    expect(play.bottomBandTop).toBe(chrome.bottomStrip.stripTop);
    expect(play.height).toBe(chrome.bottomStrip.stripTop - play.topBandBottom);
    expect(chrome.bottomStrip.stripBottom).toBe(
      GAME.height + DEFENSE_BOTTOM_HUD_SHIFT_PX,
    );
    expect(play.width).toBe(GAME.width);
  });

  it("fps overlay clears defense minimap and town header buttons", () => {
    const defense = {
      ...mockScene(),
      scene: { key: "Defense" },
    } as Parameters<typeof fpsDebugOverlayPosition>[0];
    const mini = defenseMinimapLayout(defense, safe);
    const defensePos = fpsDebugOverlayPosition(defense, safe);
    expect(defensePos.y).toBeGreaterThanOrEqual(mini.y + mini.height);

    const town = {
      ...mockScene(),
      scene: { key: "Town" },
    } as Parameters<typeof fpsDebugOverlayPosition>[0];
    const townPos = fpsDebugOverlayPosition(town, safe);
    // Below the whole town top bar (title row, night plate, status).
    expect(townPos.y).toBeGreaterThan(safe.top + TOWN_TOP_BAR_H);
  });

  it("hudTextPosition respects safe insets", () => {
    const pos = hudTextPosition({ top: 10, left: 8, right: 0, bottom: 0 });
    expect(pos.y).toBeGreaterThan(hudTextPosition(safe).y);
    expect(pos.x).toBeGreaterThan(hudTextPosition(safe).x);
  });

  it("combatChromeLayout places ATK above bottom margin", () => {
    const chrome = combatChromeLayout(scene, safe);
    expect(chrome.atkX).toBeLessThan(GAME.width);
    expect(chrome.btnY).toBeLessThan(GAME.height);
    expect(chrome.hudBand).toBe(hudBandHeight(0));
    expect(chrome.toggleW).toBeGreaterThan(0);
    // Wide, short crested plates (mockup `.tgl`).
    expect(chrome.toggleW).toBeGreaterThan(chrome.toggleH);
  });

  it("spellBarCenterY aligns with bottom HUD strip", () => {
    const y = spellBarCenterY(scene, safe, 52);
    const chrome = combatChromeLayout(scene, safe);
    expect(y).toBe(chrome.bottomStrip.stripCenterY);
    expect(chrome.btnY).toBeGreaterThanOrEqual(chrome.bottomStrip.stripTop);
    expect(chrome.btnY).toBeLessThanOrEqual(chrome.bottomStrip.stripBottom);
    expect(chrome.autoY).toBe(chrome.modeY);
    expect(chrome.autoY).toBeLessThan(chrome.btnY);
    expect(chrome.autoX).toBeLessThan(chrome.modeX);
  });

  it("keeps the AUTO / MEL pair on screen and clear of the spell slots", () => {
    const chrome = combatChromeLayout(scene, safe);
    expect(chrome.modeX + chrome.toggleW / 2).toBeLessThanOrEqual(
      GAME.width - chrome.margin,
    );
    const { firstSlotCenterX } = spellBarSlotOrigin(
      scene,
      safe,
      DEFENSE_SPELL_BAR.slotCount,
      DEFENSE_SPELL_BAR.slotSizePx,
      DEFENSE_SPELL_BAR.slotGapPx,
    );
    const cols = DEFENSE_SPELL_BAR.columnCount;
    const lastSlotRight =
      firstSlotCenterX +
      (cols - 1) *
        (DEFENSE_SPELL_BAR.slotSizePx + DEFENSE_SPELL_BAR.slotGapPx) +
      DEFENSE_SPELL_BAR.slotSizePx / 2;
    expect(chrome.autoX - chrome.toggleW / 2).toBeGreaterThan(lastSlotRight);
  });

  it("spell slots target bottom 15% of portrait canvas", () => {
    const chrome = combatChromeLayout(scene, safe);
    const { centerY, firstSlotCenterX } = spellBarSlotOrigin(
      scene,
      safe,
      DEFENSE_SPELL_BAR.slotCount,
      DEFENSE_SPELL_BAR.slotSizePx,
      DEFENSE_SPELL_BAR.slotGapPx,
    );
    expect(centerY).toBe(expectedSpellBarCenterY(scene, safe));
    const lastRowCenterY =
      centerY +
      (DEFENSE_SPELL_BAR.rowCount - 1) *
        (DEFENSE_SPELL_BAR.slotSizePx + DEFENSE_SPELL_BAR.rowGapPx);
    const gridBottom = lastRowCenterY + DEFENSE_SPELL_BAR.slotSizePx / 2;
    expect(gridBottom).toBeGreaterThan(GAME.height * 0.84);
    expect(gridBottom).toBeLessThanOrEqual(chrome.bottomStrip.stripBottom + 2);
    const lastCenterX =
      firstSlotCenterX +
      (DEFENSE_SPELL_BAR.columnCount - 1) *
        (DEFENSE_SPELL_BAR.slotSizePx + DEFENSE_SPELL_BAR.slotGapPx);
    const rowRight = lastCenterX + DEFENSE_SPELL_BAR.slotSizePx / 2;
    const rowEndMax = chrome.combatClusterLeft - scaleUiX(4);
    expect(rowRight).toBeLessThanOrEqual(rowEndMax + 0.5);
  });

  it("spell grid stays inside portrait viewport with tap padding", () => {
    const chrome = combatChromeLayout(scene, safe);
    const { firstSlotCenterX, centerY } = spellBarSlotOrigin(
      scene,
      safe,
      DEFENSE_SPELL_BAR.slotCount,
      DEFENSE_SPELL_BAR.slotSizePx,
      DEFENSE_SPELL_BAR.slotGapPx,
    );
    const half = DEFENSE_SPELL_BAR.slotSizePx / 2;
    const pad = DEFENSE_SPELL_BAR.tapPaddingPx;
    const margin = 6;
    const slot0Left = firstSlotCenterX - half - pad;
    expect(slot0Left).toBeGreaterThanOrEqual(margin);
    const lastColCenterX =
      firstSlotCenterX +
      (DEFENSE_SPELL_BAR.columnCount - 1) *
        (DEFENSE_SPELL_BAR.slotSizePx + DEFENSE_SPELL_BAR.slotGapPx);
    const rowRight = lastColCenterX + half + pad;
    expect(rowRight).toBeLessThanOrEqual(GAME.width - margin);

    const lastRowCenterY =
      centerY +
      (DEFENSE_SPELL_BAR.rowCount - 1) *
        (DEFENSE_SPELL_BAR.slotSizePx + DEFENSE_SPELL_BAR.rowGapPx);
    const gridBottom = lastRowCenterY + half + pad;
    expect(gridBottom).toBeLessThanOrEqual(chrome.bottomStrip.stripBottom + 1);
    const gridTop = centerY - half - pad;
    expect(gridTop).toBeGreaterThanOrEqual(margin);
  });

  it("nightReturnButtonPosition is below HUD band", () => {
    const btn = nightReturnButtonPosition(scene, safe);
    expect(btn.y).toBeGreaterThan(hudBandHeight(0));
    expect(btn.x + btn.width / 2).toBeLessThanOrEqual(GAME.width);
  });

  it("fits the town header inside the top bar's framed box (x 23-515, y 20-129)", () => {
    const box = { left: 23, right: 515, top: 20, bottom: 129 };
    expect(TOWN_TOP_BAR_H).toBe(164);
    const purse = townPursePosition();
    expect(purse.x + TOWN_PURSE.width).toBe(505);
    expect(purse.y).toBeGreaterThan(box.top);
    expect(purse.y + TOWN_PURSE.height / 2).toBe(townTitleY());
    const fs = townFullscreenButtonPosition();
    expect(fs.y).toBe(townTitleY());
    expect(fs.x + TOWN_HEADER_ICON / 2).toBeLessThan(purse.x);
    expect(fs.y - TOWN_HEADER_ICON / 2).toBeGreaterThan(box.top);
    // Status lines live in the header's left column, short of the fullscreen icon.
    expect(townStatusTextX()).toBe(34);
    expect(townStatusTextX()).toBeGreaterThan(box.left);
    expect(townStatusTextX() + townStatusWrapWidth()).toBeLessThan(
      townFullscreenButtonPosition().x - TOWN_HEADER_ICON / 2,
    );
    expect(townStatusTextTopY()).toBeGreaterThan(box.top);
    // Two status lines (wall, build) of ~17 px fit the top row.
    expect(townStatusTextTopY() + 2 * 17).toBeLessThanOrEqual(
      townTitleY() + 17,
    );
    // Night counter: the measured label column, rule and moon wrap the centre.
    const c = TOWN_NIGHT_COUNTER;
    const tail = c.gap + c.ruleWidth + c.gap + c.moonSize;
    for (const labelWidth of [40, 48, 60]) {
      const left = townNightCounterLeft(labelWidth);
      const right = left + labelWidth + tail;
      expect(
        Math.abs((left + right) / 2 - (box.left + box.right) / 2),
      ).toBeLessThanOrEqual(1);
      expect(left).toBeGreaterThan(box.left);
      expect(right).toBeLessThan(box.right);
    }
    expect(c.labelY).toBeGreaterThan(townStatusTextTopY() + 2 * 17);
    expect(c.numY + c.numSize * 1.3).toBeLessThan(box.bottom);
  });
});

describe("bindViewportToScale", () => {
  it("falls back to window size when no visual viewport exists", () => {
    const game = {
      config: { parent: "game" },
      scale: {
        setParentSize: vi.fn(),
        updateBounds: vi.fn(),
      },
    } as unknown as Phaser.Game;
    const listeners: Array<[string, () => void]> = [];
    vi.stubGlobal("window", {
      innerWidth: 400,
      innerHeight: 800,
      addEventListener: (type: string, fn: () => void) => {
        listeners.push([type, fn]);
      },
      removeEventListener: vi.fn(),
    });
    const unbind = bindViewportToScale(game);
    expect(game.scale.setParentSize).toHaveBeenCalledWith(400, 800);
    unbind();
    vi.unstubAllGlobals();
  });

  it("pins the parent element to the visual viewport and unbinds listeners", () => {
    const parentEl = { style: {} as Record<string, string> };
    const vvListeners: Array<[string, () => void]> = [];
    const vv = {
      width: 360,
      height: 640,
      offsetLeft: 2,
      offsetTop: 4,
      addEventListener: (type: string, fn: () => void) => {
        vvListeners.push([type, fn]);
      },
      removeEventListener: vi.fn(),
    };
    vi.stubGlobal("document", {
      getElementById: (id: string) => (id === "game" ? parentEl : null),
    });
    vi.stubGlobal("window", {
      innerWidth: 1,
      innerHeight: 1,
      visualViewport: vv,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    const game = {
      config: { parent: "missing" },
      scale: {
        setParentSize: vi.fn(),
        updateBounds: vi.fn(),
      },
    } as unknown as Phaser.Game;
    const unbind = bindViewportToScale(game);
    expect(game.scale.setParentSize).toHaveBeenCalledWith(360, 640);
    expect(parentEl.style.left).toBe("2px");
    expect(parentEl.style.top).toBe("4px");
    expect(vvListeners.map((l) => l[0])).toEqual(["resize", "scroll"]);
    unbind();
    expect(vv.removeEventListener).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
