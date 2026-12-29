import type Phaser from "phaser";
import { getDayActivitiesConfig } from "../../content/dayActivitiesConfig";
import { launchAdventureScene } from "./adventureLaunch";
import { launchReverseSiegeDefense } from "./defenseLaunch";

/** Resume or start the committed day activity after the planner commits. */
export function launchDayActivity(
  scene: Phaser.Scene,
  activityId: string,
): void {
  const def = getDayActivitiesConfig().activities.find(
    (row) => row.id === activityId,
  );
  if (def?.kind === "defense") {
    launchReverseSiegeDefense(scene, activityId);
    return;
  }
  launchAdventureScene(scene);
}
