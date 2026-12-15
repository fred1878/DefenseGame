/**
 * The compare band along a slip's foot: its lead, its changes and a bag
 * verdict.
 */
import type { ShopSkin } from "../theme/shopTheme";
import type { CardLabel } from "./cardLabelAtlas";
import { BAND_GAP, BAND_LONE_MIN } from "./cardGeometry";
import type { CardBandChange, CardVerdict } from "./shopPanelView";

/**
 * The band's changes, right to left from the band's edge, and the x the lead
 * may use. `leadEdge` is where the lead's reserved room ends, so the facts
 * fill only what is left: one that will not fit is dropped rather than
 * squeezing the lead beside it into "vs Emp…".
 */
/** How many of the band's changes, taken in order, fit whole in `room`. */
function changesThatFit(
  labels: readonly CardLabel[],
  changes: readonly CardBandChange[],
  room: number,
): number {
  let keep = 0;
  let used = 0;
  for (let i = 0; i < labels.length; i++) {
    if (!changes[i]) break;
    const w = labels[i]!.width() + (i ? BAND_GAP : 0);
    if (used + w > room) break;
    used += w;
    keep++;
  }
  return keep;
}

/** The ink of one band change: green when better, red when worse, flat when locked. */
function bandChangeInk(
  skin: ShopSkin,
  change: CardBandChange,
  locked: boolean,
): string {
  if (change.better) return skin.good;
  return locked ? skin.flat : skin.bad;
}

export function paintBandChanges(
  skin: ShopSkin,
  labels: readonly CardLabel[],
  changes: readonly CardBandChange[],
  leadEdge: number,
  right: number,
  mid: number,
  locked: boolean,
): number {
  for (let i = 0; i < labels.length; i++) {
    const change = changes[i];
    labels[i]!.setText(change?.text ?? "").setVisible(!!change);
  }
  // Take changes in order while the row holds them whole.
  const room = right - leadEdge;
  const keep = changesThatFit(labels, changes, room);
  // One fact still speaks when none fits whole: it is trimmed into the room
  // the lead left, because a slip with a bare band decides nothing.
  const lone = keep === 0 && changes.length > 0 && room >= BAND_LONE_MIN;
  let px = right;
  for (let i = 0; i < labels.length; i++) {
    const change = changes[i];
    const label = labels[i]!;
    const trimmed = i >= keep && lone && i === 0;
    if (!change || (i >= keep && !trimmed)) {
      label.setVisible(false);
      continue;
    }
    label
      .setColor(bandChangeInk(skin, change, locked))
      .setVisible(true)
      .setPosition(px, mid);
    // A lone, trimmed fact is not followed by another: it keeps the gap for
    // the lead beside it instead of eating into the lead's own room.
    if (trimmed) label.fit(change.text, room);
    px -= label.width() + (trimmed ? 0 : BAND_GAP);
  }
  return px;
}

/**
 * The verdict: KEEP in the material's brass, SELL in its own green, then the
 * reason beside it in the band's quiet ink, fitted into what the word left.
 */
export function paintVerdict(
  skin: ShopSkin,
  labels: { word: CardLabel; why: CardLabel },
  verdict: CardVerdict,
  left: number,
  right: number,
  mid: number,
): void {
  const keep = verdict.action === "keep";
  labels.word
    .setText(keep ? "KEEP" : "SELL")
    .setColor(keep ? skin.accentHi : skin.good)
    .setVisible(true)
    .setPosition(left, mid);
  const whyX = left + labels.word.width() + 6;
  labels.why
    .setText(verdict.reason)
    .setVisible(true)
    .setPosition(whyX, mid)
    .fit(verdict.reason, right - whyX);
}

/** The band's lead, split into the quiet "vs" and the name beside it. */
type BandLead = {
  /** True when the lead names something ("vs Equipped" rather than "Equipped"). */
  named: boolean;
  /** The name on its own, already set on the lead label. */
  name: string;
  /** The run both labels take together, so the facts can be given the rest. */
  width: number;
};

/**
 * Set the band's lead and measure it. The facts get what is left of the row,
 * so the lead's run is claimed before they are packed; the two labels are
 * shared with a bag slip's verdict, so both words are written here on every
 * paint rather than left from the card this one replaced.
 */
export function setBandLead(
  labels: { vs: CardLabel; lead: CardLabel },
  bandLead: string,
): BandLead {
  const named = bandLead.startsWith("vs ");
  const name = named ? bandLead.slice(3) : bandLead;
  labels.vs.setText(named ? "vs" : "").setVisible(named);
  labels.lead.setText(name);
  return {
    named,
    name,
    width: (named ? labels.vs.width() + 4 : 0) + labels.lead.width(),
  };
}

/**
 * The band's lead painted into the room `setBandLead` reserved: the quiet "vs"
 * in the band's lead ink, then the name in the slip's brightest ink, fitted
 * only when that reserve had to be capped.
 */
export function paintBandLead(
  skin: ShopSkin,
  labels: { vs: CardLabel; lead: CardLabel },
  bandLead: BandLead,
  locked: boolean,
  left: number,
  right: number,
  mid: number,
): void {
  const ink = locked ? skin.accentHi : skin.bandLead;
  labels.vs.setPosition(left, mid).setColor(ink);
  const nameX = left + (bandLead.named ? labels.vs.width() + 4 : 0);
  labels.lead
    .setColor(locked ? skin.accentHi : skin.bandName)
    .setVisible(true)
    .setPosition(nameX, mid);
  labels.lead.fit(bandLead.name, right - nameX - 4);
}
