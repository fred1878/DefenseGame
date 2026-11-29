import type { DefenseSceneE2eDelegate } from "./DefenseSceneE2ETypes";

/** E2E hooks: Fortify structures during a night. */

export type E2eStructureState = {
  uid: string;
  typeId: string;
  level: number;
  hp: number;
  hpMax: number;
  alive: boolean;
  charges: number | null;
  x: number;
  y: number;
};

export function defenseSceneE2eStructureStates(
  scene: DefenseSceneE2eDelegate,
): E2eStructureState[] {
  return (scene.run.structures?.runtimes ?? []).map((s) => ({
    uid: s.uid,
    typeId: s.typeId,
    level: s.level,
    hp: s.hp,
    hpMax: s.hpMax,
    alive: s.alive,
    charges: s.charges ?? null,
    x: s.rect.x,
    y: s.rect.y,
  }));
}

/** Damage a structure as if an enemy hit it; true when it fell. */
export function defenseSceneE2eDamageStructure(
  scene: DefenseSceneE2eDelegate,
  uid: string,
  amount: number,
): boolean {
  return scene.run.structures?.damage(uid, amount) ?? false;
}
