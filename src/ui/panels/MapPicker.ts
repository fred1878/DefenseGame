import type Phaser from "phaser";
import { GAME } from "../../config";
import { scaleUiX, scaleUiY } from "../../config/uiScale";
import {
  mapPickLabel,
  nextMapPick,
  readMapPick,
  setMapPick,
} from "../../core/defenseMapPick";
import { PALETTE } from "../theme/uiPalette";
import {
  createTouchButton,
  type TouchButtonHandle,
} from "../touch/touchButton";
import { addButtonTapTarget, type E2eTapTargets } from "./panelE2E";
import { frameTouchButton } from "../layout/uiFrame";
import {
  LAYOUT_EDIT_WIDTH,
  LAYOUT_PICK_GAP,
  LAYOUT_PICK_WIDTH,
  layoutPickRowY,
} from "./LayoutPicker";

const MAP_PICK_WIDTH = 118;

/**
 * "Map: Night road" button on the Endless and Wave Planner panels. Tapping it
 * cycles the defense map the run starts on; the choice is kept in the registry
 * and defaults to the campaign map. Hidden when the build ships one map. It
 * shares the layout picker's row when that picker is built, and centres itself
 * when the Yard does not exist yet.
 */
export class MapPicker {
  private button: TouchButtonHandle | null = null;
  private sharedRow = false;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly root: Phaser.GameObjects.Container,
    private readonly e2eId: string,
    private readonly mapIds: readonly string[],
    private readonly fallbackId: string,
    sharedRow = false,
  ) {
    this.sharedRow = sharedRow;
    this.refresh();
  }

  /** Re-centre when the layout picker appears or goes away. */
  setSharedRow(sharedRow: boolean): void {
    if (this.sharedRow === sharedRow) return;
    this.sharedRow = sharedRow;
    this.button?.container.setX(this.buttonX());
  }

  /** Build the picker (once two maps exist) or repaint its label. */
  refresh(): void {
    if (this.mapIds.length < 2) return;
    if (this.button) {
      this.button.setLabel(mapPickLabel(this.currentId()));
      return;
    }
    const h = scaleUiY(26);
    const mapW = scaleUiX(MAP_PICK_WIDTH);
    this.button = createTouchButton(
      this.scene,
      this.buttonX(),
      layoutPickRowY(),
      mapPickLabel(this.currentId()),
      () => this.cycle(),
      {
        width: mapW,
        height: h,
        depth: 510,
        fontSize: `${scaleUiX(13)}px`,
        fillColor: PALETTE.zinc700,
        strokeColor: PALETTE.zinc400,
      },
    );
    frameTouchButton(this.scene, this.button.container, "btnDark", mapW, h);
    this.root.add(this.button.container);
  }

  /** How far the layout button must shift right to share this picker's row. */
  static layoutShiftX(): number {
    return (scaleUiX(MAP_PICK_WIDTH) + scaleUiX(LAYOUT_PICK_GAP)) / 2;
  }

  private buttonX(): number {
    const mapW = scaleUiX(MAP_PICK_WIDTH);
    if (!this.sharedRow) return GAME.width / 2;
    const gap = scaleUiX(LAYOUT_PICK_GAP);
    const rowW =
      mapW +
      gap +
      scaleUiX(LAYOUT_PICK_WIDTH) +
      gap +
      scaleUiX(LAYOUT_EDIT_WIDTH);
    return (GAME.width - rowW) / 2 + mapW / 2;
  }

  private currentId(): string {
    return readMapPick(this.scene.registry, this.mapIds, this.fallbackId);
  }

  private cycle(): void {
    if (!this.button) return;
    const next = nextMapPick(this.mapIds, this.currentId());
    /* v8 ignore next -- a button exists only with two or more maps, so a pick always exists */
    if (!next) return;
    setMapPick(this.scene.registry, next);
    this.button.setLabel(mapPickLabel(next));
  }

  e2eTapTargets(out: E2eTapTargets): void {
    addButtonTapTarget(out, this.e2eId, this.button?.container);
  }
}
