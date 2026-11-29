/** Drawing helpers for `NightLootSummaryPanel`: plates, medallion, rows, tips. */
import type Phaser from "phaser";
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
import {
  VERDICT_LABEL,
  VERDICT_PART,
  type DropVerdict,
  type NightDropRow,
  type NightTip,
} from "../gearPanel/nightDropView";
import { DG_THEME, hexToInt } from "../theme/dgTheme";
import type { UiIconName } from "../icons/uiIcons";
import { hasUiPart } from "../layout/uiFrame";
import { ROW_NAME_W, TIP_H } from "./nightLootSummaryLayout";

export const VERDICT_COLOR: Record<DropVerdict, string> = {
  better: DG_THEME.statePositive,
  worse: DG_THEME.stateNegative,
  mixed: DG_THEME.accentGoldBright,
  same: DG_THEME.textSecondary,
  new: "#FDE68A",
};

export const VERDICT_LINE: Record<DropVerdict, string> = {
  better: "Every stat that changes gets better.",
  worse: "Every stat that changes gets worse.",
  mixed: "Some stats go up, some go down.",
  same: "No stat changes.",
  new: "Fills an empty slot.",
};

export type DropRowView = {
  uid: number;
  box: ReturnType<DgKit["box"]>;
  name: Phaser.GameObjects.Text;
  sub: Phaser.GameObjects.Text;
  /** Stat line plus where it is laid out. */
  stat: {
    line: StatLine;
    x: number;
    y: number;
    right: number;
  };
  verdict: Phaser.GameObjects.Image | null;
  verdictLabel: Phaser.GameObjects.Text;
  info: Tap;
  equip: Button;
};

export function paintDropRow(view: DropRowView, row: NightDropRow): void {
  setTextGlow(view.name, row.color, row.glow);
  fitText(view.name, row.name, ROW_NAME_W);
  fitText(view.sub, row.sub, ROW_NAME_W);
  view.stat.line.layout(
    row.statParts,
    view.stat.x,
    view.stat.y,
    view.stat.right,
    DG_THEME.textSecondary,
  );
  const v = row.equipped ? null : row.verdict;
  if (view.verdict) {
    view.verdict.setVisible(v !== null);
    if (v) {
      const part = VERDICT_PART[v];
      view.verdict.setTexture(uiPartKey(part));
      view.verdict.setDisplaySize(40, 40);
    }
  }
  view.verdictLabel.setText(v ? VERDICT_LABEL[v].toUpperCase() : "WORN");
  view.verdictLabel.setColor(v ? VERDICT_COLOR[v] : DG_THEME.textMuted);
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
  kit
    .text(x, y + 6, text, {
      size: 11,
      bold: true,
      color: DG_THEME.accentGold,
      originY: 0.5,
    })
    .setLetterSpacing(1.5);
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
  kit
    .text(x + 12, s.y + 14, label, {
      size: 10,
      bold: true,
      color: DG_THEME.accentGold,
      originY: 0.5,
    })
    .setLetterSpacing(1);
}

export function coinValue(
  kit: DgKit,
  x: number,
  s: { y: number; h: number },
  value: string,
  color: string,
): void {
  const cy = s.y + 46;
  if (hasUiPart(kit.scene, "dg-coin")) {
    kit.root.add(
      kit.scene.add
        .image(x + 22, cy, uiPartKey("dg-coin"))
        .setDisplaySize(21, 20),
    );
  } else {
    kit.icon(x + 22, cy, "coins", 18, DG_THEME.accentGold);
  }
  kit
    .text(x + 38, cy, value, {
      size: 24,
      title: true,
      color,
      originY: 0.5,
    })
    .setStroke("#000000", 3);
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
  kit.text(x + 16 + hp.width, s.y + 40, `/ ${summary.wallHpMax} HP`, {
    size: 11,
    color: DG_THEME.textSecondary,
    originY: 0.5,
  });
  const bx = x + 12;
  const bw = s.w - 24;
  const by = s.y + 54;
  const g = kit.scene.add.graphics();
  g.fillStyle(0x000000, 0.7).fillRect(bx, by, bw, 10);
  const fw = Math.round((bw - 4) * summary.wallRatio);
  if (fw > 0) g.fillStyle(summary.wallFill, 1).fillRect(bx + 2, by + 2, fw, 6);
  g.lineStyle(1, hexToInt(DG_THEME.accentGold), 1).strokeRect(bx, by, bw, 10);
  kit.root.add(g);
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
  kit.text(x + 58, y + 12, tip.title, {
    size: 15,
    title: true,
    color: DG_THEME.textPrimary,
  });
  const body = kit.text(x + 58, y + 33, "", {
    size: 11,
    color: DG_THEME.textSecondary,
  });
  fitText(body, tip.body, w - 70);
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
