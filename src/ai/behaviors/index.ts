import type { EnemyBehaviorId } from "../../core/enemyBehaviorIds";
import type { EnemyBehavior } from "./types";
import { meleeChaserBehavior } from "./meleeChaser";
import { bruiserBehavior } from "./bruiser";
import { arrowRainArcherBehavior } from "./arrowRainArcher";
import { javelineerBehavior } from "./javelineer";
import { stationaryRangedBehavior } from "./stationaryRanged";
import { wallSiegeBehavior } from "./wallSiege";
import { chargerBehavior } from "./charger";
import { lobberBehavior } from "./lobber";
import { casterBehavior } from "./caster";
import { artilleryBehavior } from "./artillery";
import { rangedHybridBehavior } from "./rangedHybrid";
import { wardBehavior } from "./ward";
import { shieldBearerBehavior } from "./shieldBearer";
import { blinkStalkerBehavior } from "./blinkStalker";

const BEHAVIORS: Record<EnemyBehaviorId, EnemyBehavior> = {
  meleeChaser: meleeChaserBehavior,
  bruiser: bruiserBehavior,
  arrowRainArcher: arrowRainArcherBehavior,
  javelineer: javelineerBehavior,
  stationaryRanged: stationaryRangedBehavior,
  wallSiege: wallSiegeBehavior,
  charger: chargerBehavior,
  lobber: lobberBehavior,
  caster: casterBehavior,
  artillery: artilleryBehavior,
  rangedHybrid: rangedHybridBehavior,
  ward: wardBehavior,
  shieldBearer: shieldBearerBehavior,
  blinkStalker: blinkStalkerBehavior,
};

/** Behaviour ids are validated at load (`normalizeEnemyRow`), so lookup is total. */
export function getEnemyBehavior(behaviorId: EnemyBehaviorId): EnemyBehavior {
  return BEHAVIORS[behaviorId];
}
