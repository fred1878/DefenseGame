/**
 * The slot's spell card: the gear-and-talent model behind it and the parchment
 * card that draws it. Both halves live in sibling modules; this file keeps the
 * exports the panel and the tests import.
 */
export {
  spellCardModel,
  type SpellCardRow,
} from "./spellCardModel";
export {
  renderSpellCard,
  spellCardSchoolLabel,
  type SpellCardRender,
} from "./spellCardDraw";
