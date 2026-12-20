/** One kept-drop row of `NightLootSummaryPanel`: tile, name, stats, Equip. */
import type Phaser from "phaser";
import { uiPartKey } from "../../content/uiParts";
import type { CardLabel } from "../gearPanel/cardLabelAtlas";
import type { DgKit } from "../gearPanel/dgPanelKit";
import { statLine } from "../gearPanel/dgPanelKit";
import { type NightDropRow, VERDICT_PART } from "../gearPanel/nightDropView";
import { hasUiPart } from "../layout/uiFrame";
import { DG_THEME, hexToInt } from "../theme/dgTheme";
import {
  type DropRowView,
  type DropSlotMark,
  paintDropRow,
} from "./nightLootSummaryDraw";
import { ROW_TEXT_RIGHT } from "./nightLootSummaryLayout";

/** What a row's zones report back to the panel. */
export type DropRowHooks = {
  /** Tap on the "i" disc: pin or unpin the compare tooltip. */
  onInfoTap(uid: number): void;
  onInfoOver(uid: number): void;
  onInfoOut(uid: number): void;
  onEquip(uid: number): void;
};

/** Build and paint one drop row inside the card, at `x` / `y`. */
export function paintDropRowView(
  scene: Phaser.Scene,
  kit: DgKit,
  opts: {
    x: number;
    y: number;
    w: number;
    h: number;
    row: NightDropRow;
    hooks: DropRowHooks;
  },
): DropRowView {
  const { x, y, w, h, row, hooks } = opts;
  const box = kit.box(x, y, w, h, {
    fill: DG_THEME.bgSlot,
    radius: 8,
    frame: "dark",
  });
  kit.box(x + 8, y + 8, 48, 48, {
    fill: DG_THEME.bgSlot,
    stroke: row.color,
    strokeWidth: 2,
    radius: 6,
    frame: "slot",
  });
  if (row.glow) {
    const halo = scene.add.graphics();
    kit.root.add(halo);
    const glow = hexToInt(row.color);
    halo.lineStyle(4, glow, 0.16).strokeRoundedRect(x + 4, y + 4, 56, 56, 8);
    halo.lineStyle(2, glow, 0.45).strokeRoundedRect(x + 7, y + 7, 50, 50, 7);
  }
  kit.icon(x + 32, y + 32, row.tile.icon, 28);
  // A glowing name needs the canvas pixel halo, which only a Text can draw.
  const name = kit.text(x + 66, y + 9, "", {
    size: 15,
    title: true,
    color: row.color,
  });
  const sub: CardLabel = kit.label(x + 66, y + 29, "", {
    size: 11,
    color: DG_THEME.textMuted,
  });
  // Stat line: runs grow to fit the item, so a long unique never loses a
  // stat to a fixed pool; what does not fit keeps its readable head and the
  // line ends in "…".
  const stats = statLine(kit, 12, sub.obj);
  const vx = x + 296;
  const slotVerdicts = row.slotVerdicts ?? [];
  const hasVerdictArt = hasUiPart(scene, VERDICT_PART.better);
  const verdict =
    slotVerdicts.length === 0 && hasVerdictArt
      ? scene.add.image(vx, y + 26, uiPartKey(VERDICT_PART.better))
      : null;
  if (verdict) kit.root.add(verdict);
  const verdictLabel: CardLabel = kit.label(vx, y + 53, "", {
    size: 10,
    bold: true,
    originX: 0.5,
    originY: 0.5,
    letterSpacing: 1,
  });
  // Two-slot rings / trinkets show one verdict mark per slot instead of the
  // single overall icon.
  const slotVerdictMarks: DropSlotMark[] = slotVerdicts.map((sv, i) => {
    const cx = x + 274 + i * 36;
    const image = hasVerdictArt
      ? scene.add.image(cx, y + 24, uiPartKey(VERDICT_PART.better))
      : null;
    if (image) kit.root.add(image);
    const label: CardLabel = kit.label(cx, y + 49, "", {
      size: 10,
      bold: true,
      originX: 0.5,
      originY: 0.5,
      letterSpacing: 1,
    });
    return { slot: sv.slot, image, label };
  });
  // "i" compare button: dark disc, gold ring, pixel "i".
  const ix = x + 344;
  const ring = scene.add.graphics();
  ring.fillStyle(0x1a1613, 1).fillCircle(ix, y + 32, 17);
  ring
    .lineStyle(2, hexToInt(DG_THEME.accentGold), 1)
    .strokeCircle(ix, y + 32, 17);
  kit.root.add(ring);
  if (hasUiPart(scene, "dg-info-i")) {
    kit.root.add(
      scene.add
        .image(ix, y + 32, uiPartKey("dg-info-i"))
        .setDisplaySize(10, 24),
    );
  } else {
    kit.label(ix, y + 32, "i", {
      size: 18,
      title: true,
      color: DG_THEME.accentGold,
      originX: 0.5,
      originY: 0.5,
    });
  }
  const uid = row.uid;
  const info = kit.tap(ix - 22, y + 4, 44, h - 8, () => hooks.onInfoTap(uid));
  info.zone.on("pointerover", () => hooks.onInfoOver(uid));
  info.zone.on("pointerout", () => hooks.onInfoOut(uid));
  const equip = kit.button(
    x + 368,
    y + 12,
    90,
    40,
    "Equip",
    "equip",
    null,
    () => hooks.onEquip(uid),
    { size: 15 },
  );
  const view: DropRowView = {
    uid,
    box,
    name,
    sub,
    stat: {
      line: stats,
      x: x + 66,
      y: y + 44,
      right: x + ROW_TEXT_RIGHT,
    },
    verdict,
    verdictLabel,
    slotVerdicts: slotVerdictMarks,
    info,
    equip,
  };
  paintDropRow(view, row);
  return view;
}
