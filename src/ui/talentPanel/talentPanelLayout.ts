/**
 * Talent screen geometry, board placement and the pacts ring. The pieces live
 * in sibling modules; this file keeps the names every panel part imports.
 */
export { layoutTalentBoard } from "./talentBoardPlacement";
export type { Connector, NodeSlot, TalentBoardLayout } from "./talentBoardGrid";
export {
  layoutPactRing,
  type PactChord,
  type PactRingPoint,
} from "./talentPactRingLayout";
export {
  HEADER_PILL,
  TALENT_LAYOUT,
  headerVigilBox,
} from "./talentLayoutMetrics";
