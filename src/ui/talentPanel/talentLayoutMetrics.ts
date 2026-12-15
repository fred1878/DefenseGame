/**
 * Talent screen geometry in game pixels (540×1200 portrait, the same frame as
 * the Figma mockup). Pure so it can be unit tested.
 */
export const TALENT_LAYOUT = {
  pad: 16,
  headerY: 16,
  /**
   * Tall enough for the vigil pill at `HEADER_PILL.font`, with air above the
   * close button.
   */
  headerH: 64,
  /**
   * The red close, sized to the card's height the way `DgKit.header` sizes its
   * ornaments (65–76% of the card), so it does not crowd the card's edges.
   */
  headerCloseD: 38,
  /**
   * Close centre, measured in from the right edge: enough that the enamel
   * frame floats inside the card's border instead of hugging it.
   */
  headerCloseInset: 30,
  /** Scrollable tree chips. */
  barY: 88,
  barH: 44,
  chipW: 128,
  chipGap: 8,
  /** Vigil strip: remaining · this tree's spend · attunement. */
  stripY: 140,
  stripH: 32,
  /** One flat board, five stations. */
  boardY: 196,
  boardPad: 8,
  /** Room for a two-line name plus the lit band's edge between two orb rows. */
  stationPitch: 101,
  orbR: 30,
  /** Left gutter for the station numerals, so no orb can cover them. */
  stationGutter: 30,
  /**
   * Air between the outer orbs and the board frame's inner edge. A full row of
   * five would otherwise reach the frame on both sides (the widest orb's glow
   * even past it), so the column span tucks in by this much.
   */
  gridInset: 16,
  /**
   * Node names sit under their orb and wrap to a second line when the first is
   * wider than `labelWrapW`, so a long name never runs into the panel frame or
   * its neighbour.
   */
  labelDy: 11,
  labelLineH: 13,
  labelLines: 2,
  labelWrapW: 72,
  /** Air under the last station's names, inside the board frame. */
  boardBottomPad: 8,
  /**
   * Drop from a parent orb's edge to the sideways step a blocked link makes,
   * short enough to stay above the name below the orb.
   */
  connectorNeck: 5,
  /**
   * Air above a child's orb where a sideways run steps in from its parent. Deep
   * enough to clear the orb's glow, so a long run only crosses names.
   */
  connectorEntry: 18,
  /**
   * Air between a blocked drop and the orb that stands in it. That orb's edge
   * plus this gap is one lane's offset from the parent's column, which keeps the
   * lane off the orb, its rank badge and the next column's orb.
   */
  connectorLane: 10,
  /**
   * Step between entry tracks. A second link into one row steps across on its
   * own line, higher up, so two runs never meet end to end and read as one.
   */
  connectorTrack: 6,
  /**
   * The stack below the board. Every panel keeps the same `panelGap` of air, so
   * the screen reads as one evenly spaced column.
   */
  panelGap: 16,
  /** Pacts nav row under the board. */
  navY: 737,
  navH: 56,
  /** Node card: short enough that its spare air goes to the board instead. */
  detailY: 809,
  detailH: 177,
  /** Attunement box under the node card (tree view only). */
  attuneY: 1002,
  attuneH: 110,
  actionH: 56,
  bottomPad: 16,
  /** Learn / reset buttons; the status line sits in the gap above them. */
  actionCenterY: 1156,
  actionLabelY: 1120,
  /** Pacts screen: ring of trees inside the board area. */
  ringPad: 40,
  gemR: 14,
  treeDotR: 22,
} as const;

/**
 * Header vigil pill: vigils still available. The box grows with the label and
 * stays clear of the close button.
 */
export const HEADER_PILL = {
  font: 17,
  padX: 12,
  padY: 6,
  /** Floor so a short count still reads as a plate. */
  minW: 132,
  minH: 34,
  /** Air between the plate and the close button. */
  gap: 8,
} as const;

/** Plate around the header's available-vigil label. */
export function headerVigilBox(
  textW: number,
  textH: number,
  screenW: number,
): { x: number; y: number; w: number; h: number } {
  const L = TALENT_LAYOUT;
  const w = Math.max(
    HEADER_PILL.minW,
    Math.ceil(Math.max(0, textW) + HEADER_PILL.padX * 2),
  );
  const h = Math.max(
    HEADER_PILL.minH,
    Math.ceil(Math.max(0, textH) + HEADER_PILL.padY * 2),
  );
  const closeLeft = screenW - L.pad - L.headerCloseInset - L.headerCloseD / 2;
  const right = closeLeft - HEADER_PILL.gap;
  return {
    x: right - w,
    y: L.headerY + (L.headerH - h) / 2,
    w,
    h,
  };
}
