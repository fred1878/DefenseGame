/** Tap-target id for an Adventure active ability button. */
export function adventureActiveAbilityTestId(
  count: number,
  abilityId: string,
): string {
  return count === 1
    ? "adventure-active-ability"
    : `adventure-active-ability-${abilityId}`;
}
