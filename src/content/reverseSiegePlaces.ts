/** Place names for the daytime street raids. */
export function reverseSiegePlaceName(
  activityId: string | null | undefined,
): string {
  return activityId === "reverse_siege_press"
    ? "Lantern lane"
    : "Market street";
}

/** Lower-case place phrase for end banners. */
export function reverseSiegePlacePhrase(
  activityId: string | null | undefined,
): string {
  return activityId === "reverse_siege_press"
    ? "lantern lane"
    : "market street";
}
