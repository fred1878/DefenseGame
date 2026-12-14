import type Phaser from "phaser";
import { playUiSfx } from "../../audio/uiSfx";
import type { SaveGame } from "../../core/save/saveTypes";
import type { GearCatalog } from "../../gear/gearTypes";
import { imprintTrait, salvageTrait } from "../../gear/traitSmith";
import type { ModalInputLease } from "../../input/modalBackdrop";
import { DG_THEME } from "../theme/dgTheme";
import type { Box, Button, DgKit, Tap, Tile } from "../gearPanel/dgPanelKit";
import type { CardLabel } from "../gearPanel/cardLabelAtlas";
import {
  createDetailBox,
  createOverlayRoot,
  type DetailBox,
} from "../gearPanel/gearPanelChrome";
import {
  createItemInfoOverlay,
  type ItemInfoOverlay,
} from "../gearPanel/itemInfoOverlay";
import type { ItemInfoView } from "../../gear/itemInfo";
import { playPanelSfx } from "../gearPanel/panelSfx";
import { TOWN_PANEL_TEXTURE } from "../../content/townIsoAssets";
import { addTapTarget, type E2eTapTargets } from "./panelE2E";
import {
  createTraitwrightState,
  TRAITWRIGHT_CHIP_COLS,
  TRAITWRIGHT_CHIPS,
  TRAITWRIGHT_COLS,
  TRAITWRIGHT_TILES,
  traitwrightView,
  type TraitwrightView,
} from "../gearPanel/traitwrightPanelView";

const TILE = 60;
const TILE_PITCH = 68;
const GRID_TOP = 196;
const CHIP_W = 96;
const CHIP_H = 32;
const CHIP_TOP = 430;
const CHIP_PITCH = 44;
const SORT_X = 320;
const SORT_Y = 156;
const SORT_W = 108;
const SORT_H = 32;
const DETAIL_TOP = 512;
const DETAIL_BOTTOM = 900;
const ACTION_Y = 920;

type ChipCell = {
  id: string | null;
  box: Box;
  label: CardLabel;
  tap: Tap;
};

type TileCell = {
  uid: number | null;
  tile: Tile;
  info: ItemInfoView | null;
};

/**
 * Traitwright's Hall: salvage an item that carries a trait to learn it, then
 * imprint that trait onto another bag item for gold. Equipment is never
 * listed — both actions only ever touch the bag.
 */
export class TraitwrightPanel {
  private readonly root: Phaser.GameObjects.Container;
  private readonly kit: DgKit;
  private readonly lease: ModalInputLease;
  private readonly subtitle: CardLabel;
  private readonly goldText: CardLabel;
  private readonly closeTap: Tap;
  private readonly bagLabel: ReturnType<DgKit["section"]>;
  private readonly pager: ReturnType<DgKit["pager"]>;
  private readonly sortText: CardLabel;
  private readonly sortTap: Tap;
  private readonly tiles: TileCell[] = [];
  private readonly chipLabel: ReturnType<DgKit["section"]>;
  private readonly chipPager: ReturnType<DgKit["pager"]>;
  private readonly chips: ChipCell[] = [];
  private readonly detail: DetailBox;
  private readonly emptyArt: Phaser.GameObjects.Image;
  private readonly salvage: Button;
  private readonly imprint: Button;
  private readonly footnote: Phaser.GameObjects.Text;
  private readonly itemInfo: ItemInfoOverlay;
  private state = createTraitwrightState();
  private tornDown = false;
  /** False until the workshop art lands: it is no longer on the boot batch. */
  private artReady = false;

  constructor(
    scene: Phaser.Scene,
    private readonly getSave: () => SaveGame,
    private readonly onSaveChange: (save: SaveGame) => void,
    private readonly onDismiss: (() => void) | undefined,
    private readonly catalog: GearCatalog,
  ) {
    const o = createOverlayRoot(scene);
    playUiSfx(scene, "panelOpen");
    this.root = o.root;
    this.kit = o.kit;
    this.lease = o.lease;
    const kit = this.kit;

    const head = kit.header("Traitwright", () => this.destroy(), "sparkles");
    this.subtitle = head.subtitle;
    this.goldText = head.gold;
    this.closeTap = head.close;

    this.bagLabel = kit.section(172);
    this.pager = kit.pager(456, 512, 172, (delta) =>
      this.setState({
        page: Math.max(0, this.state.page + delta),
        note: null,
      }),
    );
    kit.box(SORT_X, SORT_Y, SORT_W, SORT_H, {
      fill: DG_THEME.buttonNeutral,
      stroke: DG_THEME.borderSteel,
      radius: 8,
      frame: "btn",
    });
    kit.icon(SORT_X + 18, SORT_Y + SORT_H / 2, "sort", 16);
    this.sortText = kit.label(SORT_X + 30, SORT_Y + SORT_H / 2, "", {
      size: 13,
      originY: 0.5,
    });
    this.sortTap = kit.tap(SORT_X - 4, SORT_Y - 4, SORT_W + 8, SORT_H + 8, () =>
      this.setState({
        sort: this.state.sort === "level" ? "slot" : "level",
        page: 0,
        note: null,
      }),
    );

    for (let i = 0; i < TRAITWRIGHT_TILES; i++) {
      const x = 16 + (i % TRAITWRIGHT_COLS) * TILE_PITCH;
      const y = GRID_TOP + Math.floor(i / TRAITWRIGHT_COLS) * TILE_PITCH;
      const cell: TileCell = {
        uid: null,
        info: null,
        tile: kit.tile(x, y, TILE, () => this.selectItem(cell.uid), {
          onInfo: () => {
            /* v8 ignore next -- the info badge is armed only when refresh gave this tile a view */
            if (cell.info) this.itemInfo.open(cell.info);
          },
        }),
      };
      this.tiles.push(cell);
    }

    this.chipLabel = kit.section(400);
    this.chipPager = kit.pager(470, 514, 400, (delta) =>
      this.setState({
        traitPage: Math.max(0, this.state.traitPage + delta),
        note: null,
      }),
    );
    for (let i = 0; i < TRAITWRIGHT_CHIPS; i++) {
      const x = 16 + (i % TRAITWRIGHT_CHIP_COLS) * (CHIP_W + 7);
      const y = CHIP_TOP + Math.floor(i / TRAITWRIGHT_CHIP_COLS) * CHIP_PITCH;
      const chip: ChipCell = {
        id: null,
        box: kit.box(x, y, CHIP_W, CHIP_H, {
          fill: DG_THEME.bgRaised,
          stroke: DG_THEME.borderIron,
          radius: 12,
        }),
        label: kit.label(x + CHIP_W / 2, y + CHIP_H / 2, "", {
          size: 12,
          bold: true,
          originX: 0.5,
          originY: 0.5,
        }),
        tap: kit.tap(x, y, CHIP_W, CHIP_H, () => {
          /* v8 ignore next -- refresh disables a chip cell that holds no trait */
          if (chip.id) this.selectTrait(chip.id);
        }),
      };
      this.chips.push(chip);
    }

    this.detail = createDetailBox(kit, DETAIL_TOP, DETAIL_BOTTOM, (view) =>
      this.itemInfo.open(view),
    );
    // The workshop fills the detail card until an item is picked: the hall's
    // own art, sized to the card's empty lower half.
    const artKey = TOWN_PANEL_TEXTURE.traitwrightWorkshop;
    this.artReady = scene.textures.exists(artKey);
    this.emptyArt = scene.add
      .image(270, 706, artKey)
      .setDisplaySize(476, 268)
      .setAlpha(0.92)
      .setVisible(this.artReady);
    this.root.add(this.emptyArt);
    if (!this.artReady && typeof scene.textures.once === "function") {
      // Loaded behind Town's first frame (docs/MENU_PERF.md), so an early open
      // shows the card without it until the file lands.
      scene.textures.once(`addtexture-${artKey}`, () => {
        if (this.tornDown) return;
        this.artReady = true;
        this.emptyArt.setTexture(artKey).setDisplaySize(476, 268);
        this.refresh();
      });
    }
    this.salvage = kit.button(16, ACTION_Y, 250, 50, "", "sell", "hammer", () =>
      this.onSalvage(),
    );
    this.imprint = kit.button(
      274,
      ACTION_Y,
      250,
      50,
      "",
      "equip",
      "sparkles",
      () => this.onImprint(),
    );
    // Canvas Text: the footnote wraps, which only a canvas Text lays out.
    this.footnote = kit.text(270, 986, "", {
      size: 12,
      color: DG_THEME.textSecondary,
      originX: 0.5,
      originY: 0.5,
      wrap: 500,
    });
    this.itemInfo = createItemInfoOverlay(scene, this.root);
    this.refresh();
    kit.whenTitleFontReady(() => {
      if (!this.tornDown) this.refresh();
    });
  }

  private setState(patch: Partial<typeof this.state>): void {
    this.state = { ...this.state, ...patch };
    this.refresh();
  }

  private selectItem(uid: number | null): void {
    if (uid === null) return;
    this.itemInfo.close();
    this.setState({ selectedUid: uid, note: null });
  }

  private selectTrait(id: string): void {
    this.itemInfo.close();
    this.setState({
      selectedTrait: this.state.selectedTrait === id ? null : id,
      note: null,
    });
  }

  private onSalvage(): void {
    const uid = this.state.selectedUid;
    if (uid === null) return;
    const out = salvageTrait(this.catalog, this.getSave(), uid);
    playPanelSfx(this.kit.scene, out ? "sell" : "error");
    if (!out) return;
    this.onSaveChange(out.save);
    this.state = {
      ...this.state,
      selectedUid: null,
      note: `Learned ${out.learned.label}.`,
    };
    this.refresh();
  }

  private onImprint(): void {
    const uid = this.state.selectedUid;
    const traitId = this.state.selectedTrait;
    if (uid === null || !traitId) return;
    const before = this.getSave().gold;
    const next = imprintTrait(this.catalog, this.getSave(), uid, traitId);
    playPanelSfx(this.kit.scene, next ? "coinSpend" : "error");
    if (!next) return;
    const trait = this.catalog.traits[traitId];
    this.onSaveChange(next);
    this.state = {
      ...this.state,
      /* v8 ignore next -- the imprint just resolved this trait id, so the row exists */
      note: `Imprinted ${trait?.label ?? traitId} for ${before - next.gold}g.`,
    };
    this.refresh();
  }

  private refresh(): void {
    const v = traitwrightView(this.catalog, this.getSave(), this.state);
    // Same 244px gap before the gold pill as the shop header.
    this.subtitle.shrink(v.subtitle, 244);
    this.goldText.shrink(v.gold, 62, 12);
    this.bagLabel.left.setText(v.bagLabel.toUpperCase());
    this.pager.set(v.page, v.pages);
    this.sortText.setText(v.sortLabel);

    this.tiles.forEach((cell, i) => {
      const t = v.tiles[i];
      cell.uid = t?.uid ?? null;
      cell.info = t?.info ?? null;
      cell.tile.show(t?.tile ?? null, {
        selected: t?.selected ?? false,
        info: !!t?.info,
      });
    });

    this.chipLabel.left.setText(v.traitsLabel.toUpperCase());
    this.chipPager.set(v.traitPage, v.traitPages);
    this.chips.forEach((chip, i) => {
      const c = v.chips[i];
      chip.id = c?.id ?? null;
      const on = !!c;
      chip.box.g.setVisible(on);
      chip.label.setVisible(on);
      chip.tap.setEnabled(on);
      if (!c) return;
      chip.box.paint(
        c.selected
          ? {
              fill: DG_THEME.accentGold,
              stroke: DG_THEME.accentGoldBright,
              radius: 12,
            }
          : {
              fill: c.ready ? DG_THEME.bgSelected : DG_THEME.bgRaised,
              stroke: c.ready ? DG_THEME.borderSteel : DG_THEME.borderIron,
              radius: 12,
            },
      );
      chip.label
        .setText(c.label)
        .setColor(c.selected ? DG_THEME.bgPanel : DG_THEME.textPrimary);
      chip.label.fit(c.label, CHIP_W - 10);
    });

    this.detail.show(v.detail, "");
    this.emptyArt.setVisible(this.artReady && !v.detail.tile);
    this.setAction(this.salvage, v, "salvage");
    this.setAction(this.imprint, v, "imprint");
    this.footnote.setText(v.footnote.text).setColor(v.footnote.color);
  }

  private setAction(
    btn: Button,
    v: TraitwrightView,
    id: "salvage" | "imprint",
  ): void {
    const a = v.actions.find((x) => x.id === id);
    /* v8 ignore next -- the view always lists both Salvage and Imprint */
    if (!a) {
      btn.set({ visible: false });
      return;
    }
    btn.set({
      visible: true,
      label: a.label,
      style: a.style,
      icon: a.icon,
      enabled: a.enabled,
    });
  }

  destroy(): void {
    if (this.tornDown) return;
    this.tornDown = true;
    playUiSfx(this.kit.scene, "panelClose");
    this.itemInfo.destroy();
    this.lease.release();
    if (this.root.active) this.root.destroy();
    this.onDismiss?.();
  }

  e2eTapTargets(): E2eTapTargets {
    const out: E2eTapTargets = {};
    addTapTarget(out, "tw-close", this.closeTap);
    addTapTarget(out, "tw-prev", this.pager.prev);
    addTapTarget(out, "tw-next", this.pager.next);
    addTapTarget(out, "tw-sort", this.sortTap);
    addTapTarget(out, "tw-traits-prev", this.chipPager.prev);
    addTapTarget(out, "tw-traits-next", this.chipPager.next);
    this.tiles.forEach((cell, i) => {
      if (cell.uid === null) return;
      addTapTarget(out, `tw-item-${i}`, cell.tile.tap);
      addTapTarget(out, `tw-item-info-${i}`, cell.tile.infoTap);
    });
    this.chips.forEach((chip) => {
      if (chip.id) addTapTarget(out, `tw-trait-${chip.id}`, chip.tap);
    });
    for (const [id, btn] of [
      ["tw-salvage", this.salvage],
      ["tw-imprint", this.imprint],
    ] as const) {
      if (btn.visible && btn.enabled) addTapTarget(out, id, btn.tap);
    }
    return out;
  }
}
