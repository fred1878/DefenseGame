/**
 * The one command path the Blacksmith / Trader and the Gear bag panels share:
 * close the open info sheet, reduce the command, keep the tab's chip and
 * order, store the new state, play the command's sound, store a save the
 * command changed, then repaint. Each panel keeps its own state field and its
 * own `refresh`, so what differs between the two stays with the panel.
 */
import type { SaveGame } from "../../core/save/saveTypes";
import {
  type GearPanelCommand,
  type GearPanelContext,
  type GearPanelState,
  reduceGearPanel,
  rememberTabChoices,
} from "./gearPanelLogic";

export type GearPanelDispatchArgs = {
  ctx: GearPanelContext;
  save: SaveGame;
  state: GearPanelState;
  cmd: GearPanelCommand;
  /** Rows a page holds: the shop's own count, or the bag's tile count. */
  perPage: number;
  /** Close the item info sheet before the command moves the item under it. */
  closeItemInfo: () => void;
  /** Store the reduced state before the panel repaints from it. */
  setState: (state: GearPanelState) => void;
  /** Play the command's sound. `changed` is whether the save moved. */
  playSfx: (type: GearPanelCommand["type"], changed: boolean) => void;
  /** Store a save a command changed. A refused command stores nothing. */
  onSaveChange: (save: SaveGame) => void;
  /** Repaint the panel from the state this call stored. */
  refresh: () => void;
};

/**
 * Apply one command the way both gear panels do, and return the state it left
 * behind. The panel stores the result and reads nothing else from this call.
 */
export function dispatchGearPanelCommand(
  args: GearPanelDispatchArgs,
): GearPanelState {
  args.closeItemInfo();
  const { save, state } = reduceGearPanel(
    args.ctx,
    args.save,
    args.state,
    args.cmd,
    args.perPage,
  );
  // The reducer is pure: the panel keeps the tab's chip and order.
  // Each shop writes its own slot, so the blacksmith and the trader do not
  // inherit each other's chip or order. The bag panel writes the bag slot.
  rememberTabChoices(args.cmd, state, args.ctx.shop?.id ?? "bag");
  args.setState(state);
  const changed = save !== args.save;
  args.playSfx(args.cmd.type, changed);
  if (changed) args.onSaveChange(save);
  args.refresh();
  return state;
}
