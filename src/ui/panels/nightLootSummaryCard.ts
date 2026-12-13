/** Card painting for `NightLootSummaryPanel`: header, plates, spoils, footer. */
import type Phaser from "phaser";
import { GAME } from "../../config";
import type { NightLootSummary } from "../../gear/nightLootSummary";
import { type DgKit, fitText, type Tap } from "../gearPanel/dgPanelKit";
import type { NightTip } from "../gearPanel/nightDropView";
import { frameTouchButton } from "../layout/uiFrame";
import { DG_THEME, hexToInt } from "../theme/dgTheme";
import {
  createTouchButton,
  type TouchButtonHandle,
} from "../touch/touchButton";
import {
  coinValue,
  drawDivider,
  drawMedallion,
  sectionLabel,
  statPlate,
  tipRow,
  wallValue,
} from "./nightLootSummaryDraw";
import {
  ROW_GAP,
  TIP_H,
  type NightSummaryLayout,
} from "./nightLootSummaryLayout";

/** Result medallion, headline, flavour line and the gold rule under them. */
export function paintCardHead(
  kit: DgKit,
  L: NightSummaryLayout,
  summary: NightLootSummary,
): void {
  drawMedallion(
    kit,
    L.centerX,
    L.cardTop + 2,
    summary.won ? "shield" : "flame",
    summary.won,
  );

  const title = kit
    .text(L.centerX, L.titleY, summary.headline, {
      size: 28,
      title: true,
      color: summary.won ? DG_THEME.accentGoldBright : "#FCA5A5",
      originX: 0.5,
    })
    .setStroke("#000000", 4);
  kit.whenTitleFontReady(() => fitText(title, summary.headline, L.innerW));
  kit
    .text(L.centerX, L.flavorY, summary.flavor, {
      size: 13,
      color: DG_THEME.textSecondary,
      originX: 0.5,
      wrap: L.innerW,
    })
    .setAlign("center");
  drawDivider(kit, L.centerX, L.dividerY, L.innerW);
}

/** Gold earned / total gold / wall plates; returns the total-gold plate text. */
export function paintStatPlates(
  kit: DgKit,
  L: NightSummaryLayout,
  summary: NightLootSummary,
): Phaser.GameObjects.Text {
  const sx = (i: number) => L.innerL + i * (L.stats.w + L.stats.gap);
  statPlate(kit, sx(0), L.stats, summary.won ? "GOLD EARNED" : "GOLD SALVAGED");
  coinValue(
    kit,
    sx(0),
    L.stats,
    `+${summary.goldEarned}`,
    DG_THEME.statePositive,
  );
  statPlate(kit, sx(1), L.stats, "TOTAL GOLD");
  const gold = coinValue(
    kit,
    sx(1),
    L.stats,
    `${summary.goldTotal}`,
    DG_THEME.accentGoldBright,
  );
  statPlate(kit, sx(2), L.stats, "WALL");
  wallValue(kit, sx(2), L.stats, summary);
  return gold;
}

/** The SPOILS title, and the compare hint when the rows can be compared. */
export function paintSpoilsHeader(
  kit: DgKit,
  L: NightSummaryLayout,
  hasDrops: boolean,
): void {
  sectionLabel(kit, L.innerL, L.spoilsY, "SPOILS OF THE NIGHT");
  kit.label(
    L.innerL + L.innerW,
    L.spoilsY + 6,
    hasDrops ? "tap i to compare" : "",
    { size: 11, color: DG_THEME.textMuted, originX: 1, originY: 0.5 },
  );
}

/** The empty-loot box of a night that kept nothing. */
export function paintEmptySpoils(
  kit: DgKit,
  L: NightSummaryLayout,
  summary: NightLootSummary,
): void {
  if (L.emptyY === null) return;
  kit.box(L.innerL, L.emptyY, L.innerW, 56, {
    fill: DG_THEME.bgSlot,
    stroke: DG_THEME.borderIron,
    radius: 8,
    frame: "dark",
  });
  kit.icon(L.innerL + 34, L.emptyY + 28, "lock", 24, DG_THEME.textMuted);
  kit.label(
    L.innerL + 62,
    L.emptyY + 28,
    summary.emptyLootText ?? "No loot this night.",
    { size: 14, color: DG_THEME.textSecondary, originY: 0.5 },
  );
}

/** One plain row per unsold item, for a card with no drop context. */
export function paintItemRows(
  kit: DgKit,
  L: NightSummaryLayout,
  fallbackRows: NightLootSummary["items"],
): void {
  fallbackRows.forEach((item, i) => {
    const y = L.rows.y + i * (L.rows.h + L.rows.gap);
    kit.box(L.innerL, y, L.innerW, L.rows.h, {
      fill: DG_THEME.bgSlot,
      radius: 8,
      frame: "dark",
    });
    kit.label(L.innerL + 16, y + L.rows.h / 2, `• ${item.name}`, {
      size: 16,
      color: item.color,
      originY: 0.5,
    });
  });
}

/** The auto-sold note under the spoils. */
export function paintSoldNote(
  kit: DgKit,
  L: NightSummaryLayout,
  summary: NightLootSummary,
): void {
  if (L.soldY === null || !summary.soldNote) return;
  kit.icon(L.innerL + 10, L.soldY + 10, "coins", 16, DG_THEME.accentGold);
  kit.text(L.innerL + 24, L.soldY + 10, summary.soldNote, {
    size: 12,
    color: "#FCD34D",
    originY: 0.5,
    wrap: L.innerW - 24,
  });
}

/** The structure line under the spoils: losses and the repair bill. */
export function paintStructureLine(
  kit: DgKit,
  L: NightSummaryLayout,
  note: string,
): Phaser.GameObjects.Text | null {
  if (L.structuresY === null) return null;
  kit.icon(
    L.innerL + 10,
    L.structuresY + 10,
    "shield",
    16,
    DG_THEME.accentGold,
  );
  return kit.text(L.innerL + 24, L.structuresY + 10, note, {
    size: 12,
    color: "#FCD34D",
    originY: 0.5,
    wrap: L.innerW - 24,
  });
}

/** The TIPS block of a lost night. */
export function paintTips(
  kit: DgKit,
  L: NightSummaryLayout,
  tips: readonly NightTip[],
): void {
  const block = L.tips;
  if (!block) return;
  sectionLabel(kit, L.innerL, block.headerY, "TIPS");
  tips.forEach((tip, i) => {
    tipRow(kit, L.innerL, block.y + i * (TIP_H + ROW_GAP), L.innerW, tip);
  });
}

/** The card's "Night report" row: the report screen's own link inside the card. */
export function paintReportLink(
  scene: Phaser.Scene,
  kit: DgKit,
  L: NightSummaryLayout,
  y: number,
  h: number,
  onOpen: () => void,
): Tap {
  kit.box(L.innerL, y, L.innerW, h, {
    fill: DG_THEME.bgSlot,
    radius: 6,
    frame: "dark",
  });
  // A two-page book, the report's mark: no icon-strip glyph for it in-game.
  const gold = hexToInt(DG_THEME.accentGold);
  const g = scene.add.graphics();
  const gx = L.innerL + 14;
  const gy = y + h / 2 - 5;
  g.fillStyle(gold, 1);
  g.fillRect(gx, gy, 5, 10);
  g.fillRect(gx + 6, gy, 5, 10);
  g.fillStyle(0x000000, 1).fillRect(gx + 5, gy, 1, 10);
  kit.root.add(g);
  kit.label(L.innerL + 28, y + h / 2, "NIGHT REPORT", {
    size: 10,
    bold: true,
    letterSpacing: 1.2,
    color: DG_THEME.accentGold,
    originY: 0.5,
  });
  kit.label(L.innerL + L.innerW - 14, y + h / 2, "›", {
    size: 16,
    color: DG_THEME.accentGold,
    originX: 1,
    originY: 0.5,
  });
  const tap = kit.tap(L.innerL, y, L.innerW, h, onOpen);
  tap.zone.setData("testid", "defense-night-report-link");
  return tap;
}

/** The card's "Repair all" button: pays the bill and rewrites the note. */
export function paintRepairButton(
  scene: Phaser.Scene,
  slot: { y: number; w: number; h: number },
  cost: number,
  onPay: () => void,
): TouchButtonHandle {
  const btn = createTouchButton(
    scene,
    GAME.width / 2,
    slot.y + slot.h / 2,
    `Repair all · ${cost}g`,
    onPay,
    {
      width: slot.w,
      height: slot.h,
      depth: 410,
      fontSize: "20px",
      fillColor: hexToInt(DG_THEME.statePositive),
      strokeColor: hexToInt(DG_THEME.accentGold),
      tapPadding: 4,
    },
  );
  frameTouchButton(scene, btn.container, "btnGreen", slot.w, slot.h);
  btn.container.setData("testid", "defense-repair-all");
  return btn;
}

/** Back to Town. */
export function paintReturnButton(
  scene: Phaser.Scene,
  L: NightSummaryLayout,
  onReturn: () => void,
): TouchButtonHandle {
  const returnBtn = createTouchButton(
    scene,
    L.centerX,
    L.button.y + L.button.h / 2,
    "Back to Town",
    onReturn,
    {
      width: L.button.w,
      height: L.button.h,
      depth: 410,
      fontSize: "22px",
      fillColor: hexToInt(DG_THEME.buttonNeutral),
      strokeColor: hexToInt(DG_THEME.accentGold),
      tapPadding: 4,
    },
  );
  frameTouchButton(scene, returnBtn.container, "btn", L.button.w, L.button.h);
  returnBtn.container.setData("testid", "defense-return-to-town");
  return returnBtn;
}

/** The structure note after a tap: the losses stay, the bill becomes an outcome. */
export function noteAfterRepair(
  summary: NightLootSummary,
  paid: number,
): string {
  const parts = (summary.structureNote ?? "")
    .split(" · ")
    .filter((p) => p.length > 0 && !p.startsWith("repair "));
  parts.push(paid > 0 ? `repaired for ${paid}g` : "not enough gold");
  return parts.join(" · ");
}
