/** Drawing helpers for `NightLootSummaryPanel`: plates, medallion, rows, tips. */
import type Phaser from "phaser";
import type { EquipSlot } from "../../gear/gearTypes";
import type { NightLootSummary } from "../../gear/nightLootSummary";
import { isNightSummaryReturnKey } from "../../gear/nightLootSummary";
import { uiPartKey } from "../../content/uiParts";
import {
  type DgKit,
  fitText,
  setTextGlow,
  type Button,
  type StatLine,
  type Tap,
} from "../gearPanel/dgPanelKit";
import type { CardLabel } from "../gearPanel/cardLabelAtlas";
import {
  VERDICT_LABEL,
  VERDICT_PART,
  type DropVerdict,
  type NightDropRow,
  type NightTip,
} from "../gearPanel/nightDropView";
import { DG_THEME, hexToInt } from "../theme/dgTheme";
import type { UiIconName } from "../icons/uiIcons";
import { ROW_NAME_W, TIP_H } from "./nightLootSummaryLayout";

export const VERDICT_COLOR: Record<DropVerdict, string> = {
  better: DG_THEME.statePositive,
  equal: DG_THEME.textSecondary,
  worse: DG_THEME.stateNegative,
};

export type DropRowView = {
  uid: number;
  box: ReturnType<DgKit["box"]>;
  /** A canvas Text: a glowing name needs the pixel halo only Text can draw. */
  name: Phaser.GameObjects.Text;
  sub: CardLabel;
  /** Stat line plus where it is laid out. */
  stat: {
    line: StatLine;
    x: number;
    y: number;
    right: number;
  };
  verdict: Phaser.GameObjects.Image | null;
  verdictLabel: CardLabel;
  /** Per-slot compare marks for a two-slot ring / trinket; empty otherwise. */
  slotVerdicts: DropSlotMark[];
  info: Tap;
  equip: Button;
};

/** One slot's compare mark on a ring / trinket drop row. */
export type DropSlotMark = {
  slot: EquipSlot;
  image: Phaser.GameObjects.Image | null;
  label: CardLabel;
};

/** Compact slot tag under a ring / trinket verdict mark: "R1", "T2". */
function slotMarkLabel(slot: EquipSlot): string {
  return `${slot[0]!.toUpperCase()}${slot.slice(-1)}`;
}

function setSlotMarkVisible(mark: DropSlotMark, visible: boolean): void {
  if (mark.image) mark.image.setVisible(visible);
  mark.label.setVisible(visible);
}

export function paintDropRow(view: DropRowView, row: NightDropRow): void {
  setTextGlow(view.name, row.color, row.glow);
  fitText(view.name, row.name, ROW_NAME_W);
  view.sub.fit(row.sub, ROW_NAME_W);
  view.stat.line.layout(
    row.statParts,
    view.stat.x,
    view.stat.y,
    view.stat.right,
    DG_THEME.textSecondary,
  );
  const slotVerdicts = row.slotVerdicts ?? [];
  if (row.equipped) {
    view.verdict?.setVisible(false);
    for (const mark of view.slotVerdicts) setSlotMarkVisible(mark, false);
    view.verdictLabel.setVisible(true);
    view.verdictLabel.setText("WORN");
    view.verdictLabel.setColor(DG_THEME.textMuted);
  } else if (slotVerdicts.length > 0) {
    // A ring / trinket has a verdict icon and slot tag for each of its slots.
    view.verdict?.setVisible(false);
    view.verdictLabel.setVisible(false);
    view.slotVerdicts.forEach((mark, i) => {
      const v = slotVerdicts[i]!.verdict;
      setSlotMarkVisible(mark, true);
      if (mark.image) {
        mark.image.setTexture(uiPartKey(VERDICT_PART[v]));
        mark.image.setDisplaySize(28, 28);
      }
      mark.label.setText(slotMarkLabel(mark.slot));
      mark.label.setColor(VERDICT_COLOR[v]);
    });
  } else {
    const v = row.verdict;
    if (view.verdict) {
      view.verdict.setVisible(true);
      view.verdict.setTexture(uiPartKey(VERDICT_PART[v]));
      view.verdict.setDisplaySize(40, 40);
    }
    view.verdictLabel.setVisible(true);
    view.verdictLabel.setText(VERDICT_LABEL[v].toUpperCase());
    view.verdictLabel.setColor(VERDICT_COLOR[v]);
  }
  // Equip is a swap: always available unless this drop is already worn.
  view.equip.set(
    row.equipped
      ? { label: "Worn", style: "neutral", enabled: false }
      : { label: "Equip", style: "equip", enabled: true },
  );
}

export function drawMedallion(
  kit: DgKit,
  cx: number,
  cy: number,
  icon: UiIconName,
  won: boolean,
): void {
  const g = kit.scene.add.graphics();
  g.fillStyle(0x1a1613, 1).fillEllipse(cx, cy, 64, 74);
  g.lineStyle(4, hexToInt(DG_THEME.accentGold), 1).strokeEllipse(
    cx,
    cy,
    64,
    74,
  );
  g.lineStyle(1, 0x000000, 0.8).strokeEllipse(cx, cy, 72, 82);
  g.fillStyle(won ? 0x2a211a : 0x3b1218, 1).fillEllipse(cx, cy, 48, 58);
  kit.root.add(g);
  kit.icon(cx, cy, icon, 30, won ? DG_THEME.accentGoldBright : "#FCA5A5");
}

export function drawDivider(
  kit: DgKit,
  cx: number,
  y: number,
  w: number,
): void {
  const g = kit.scene.add.graphics();
  const gold = hexToInt(DG_THEME.accentGold);
  g.lineStyle(2, gold, 0.8);
  g.lineBetween(cx - w / 2 + 20, y, cx - 14, y);
  g.lineBetween(cx + 14, y, cx + w / 2 - 20, y);
  g.fillStyle(gold, 1).fillTriangle(cx - 8, y, cx, y - 8, cx + 8, y);
  g.fillTriangle(cx - 8, y, cx, y + 8, cx + 8, y);
  g.fillStyle(0x9f1d2b, 1).fillRect(cx - 2, y - 2, 4, 4);
  kit.root.add(g);
}

export function sectionLabel(
  kit: DgKit,
  x: number,
  y: number,
  text: string,
): void {
  kit.label(x, y + 6, text, {
    size: 11,
    bold: true,
    color: DG_THEME.accentGold,
    originY: 0.5,
    letterSpacing: 1.5,
  });
}

export function statPlate(
  kit: DgKit,
  x: number,
  s: { y: number; h: number; w: number },
  label: string,
): void {
  kit.box(x, s.y, s.w, s.h, {
    fill: DG_THEME.bgSlot,
    stroke: DG_THEME.borderIron,
    radius: 6,
    frame: "dark",
  });
  kit.label(x + 12, s.y + 14, label, {
    size: 10,
    bold: true,
    color: DG_THEME.accentGold,
    originY: 0.5,
    letterSpacing: 1,
  });
}

export function coinValue(
  kit: DgKit,
  x: number,
  s: { y: number; h: number },
  value: string,
  color: string,
): Phaser.GameObjects.Text {
  const cy = s.y + 46;
  // The same gold icon as the trader / blacksmith gold pill and item prices.
  kit.icon(x + 22, cy, "coins", 20, DG_THEME.accentGold);
  return kit
    .text(x + 38, cy, value, {
      size: 24,
      title: true,
      color,
      originY: 0.5,
    })
    .setStroke("#000000", 3);
}

/**
 * The 10px wall fill bar: black bed, coloured share, gold frame. The night card
 * and the night report's Field board both draw it, so it lives here.
 */
export function wallBar(
  kit: DgKit,
  x: number,
  y: number,
  w: number,
  ratio: number,
  fill: number,
): void {
  const g = kit.scene.add.graphics();
  g.fillStyle(0x000000, 0.7).fillRect(x, y, w, 10);
  const fw = Math.round((w - 4) * Math.max(0, Math.min(1, ratio)));
  if (fw > 0) g.fillStyle(fill, 1).fillRect(x + 2, y + 2, fw, 6);
  g.lineStyle(1, hexToInt(DG_THEME.accentGold), 1).strokeRect(x, y, w, 10);
  kit.root.add(g);
}

export function wallValue(
  kit: DgKit,
  x: number,
  s: { y: number; h: number; w: number },
  summary: NightLootSummary,
): void {
  const hp = kit
    .text(x + 12, s.y + 38, `${summary.wallHp}`, {
      size: 22,
      title: true,
      color: summary.wallHp > 0 ? DG_THEME.textPrimary : DG_THEME.stateNegative,
      originY: 0.5,
    })
    .setStroke("#000000", 3);
  kit.label(x + 16 + hp.width, s.y + 40, `/ ${summary.wallHpMax} HP`, {
    size: 11,
    color: DG_THEME.textSecondary,
    originY: 0.5,
  });
  wallBar(kit, x + 12, s.y + 54, s.w - 24, summary.wallRatio, summary.wallFill);
}

export function tipRow(
  kit: DgKit,
  x: number,
  y: number,
  w: number,
  tip: NightTip,
): void {
  kit.box(x, y, w, TIP_H, {
    fill: DG_THEME.bgSlot,
    radius: 8,
    frame: "dark",
  });
  const g = kit.scene.add.graphics();
  g.fillStyle(0x1a1613, 1).fillEllipse(x + 30, y + TIP_H / 2, 34, 40);
  g.lineStyle(2, hexToInt(DG_THEME.accentGold), 1).strokeEllipse(
    x + 30,
    y + TIP_H / 2,
    34,
    40,
  );
  kit.root.add(g);
  kit.icon(x + 30, y + TIP_H / 2, tip.icon, 18, DG_THEME.accentGoldBright);
  kit.label(x + 58, y + 12, tip.title, {
    size: 15,
    title: true,
    color: DG_THEME.textPrimary,
  });
  const body = kit.label(x + 58, y + 33, "", {
    size: 11,
    color: DG_THEME.textSecondary,
  });
  body.fit(tip.body, w - 70);
}

/** Bind Enter / Space to the return action; returns the unbind. */
export function bindReturnKeys(
  onReturn: () => void,
  isTornDown: () => boolean,
): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (event: KeyboardEvent) => {
    if (isTornDown()) return;
    if (!isNightSummaryReturnKey(event)) return;
    event.preventDefault();
    onReturn();
  };
  window.addEventListener("keydown", handler);
  return () => window.removeEventListener("keydown", handler);
}
