/**
 * The slot's spell card: the gear-and-talent model behind it and the parchment
 * card that draws it. Both halves live in sibling modules; this file keeps the
 * exports the panel and the tests import.
 */
export {
  spellCardModel,
  type SpellCardColumn,
  type SpellCardContext,
  type SpellCardContributor,
  type SpellCardModel,
  type SpellCardRow,
} from "./spellCardModel";
export {
  mechanicLabel,
  paperButton,
  renderSpellCard,
  spellCardSchoolLabel,
  type SpellCardRender,
} from "./spellCardDraw";
