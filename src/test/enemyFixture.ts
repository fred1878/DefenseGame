import type { EnemyDef } from "../core/data/DataStore";
import type { EnemyBehaviorId } from "../core/enemyBehaviorIds";
import { fakeScene } from "./fakeScene";
import { shippedEnemyCombatForBehavior } from "./shippedEnemyCombat";

/**
 * A fake scene whose physics sprites carry a body stub: enough for the enemy
 * spawn path, which tunes friction, bounce and the body circle.
 */
export function enemySceneWithBody(): ReturnType<typeof fakeScene> {
  const scene = fakeScene();
  const physicsAdd = scene.physics.add as unknown as {
    sprite: (...args: unknown[]) => { body: unknown };
  };
  const origSprite = physicsAdd.sprite.bind(physicsAdd);
  scene.physics = {
    add: {
      sprite: ((...args: unknown[]) => {
        const sprite = origSprite(...args) as { body: unknown };
        const body = sprite.body as {
          setFriction?: unknown;
          setBounce?: unknown;
          setCollideWorldBounds?: unknown;
          setCircle?: unknown;
          reset?: unknown;
          setVelocity?: unknown;
          enable?: boolean;
          velocity: { x: number; y: number };
        };
        body.setFriction = () => body;
        body.setBounce = () => body;
        body.setCollideWorldBounds = () => body;
        body.setCircle = () => body;
        body.reset = () => undefined;
        body.setVelocity = (vx: number, vy: number) => {
          body.velocity.x = vx;
          body.velocity.y = vy;
          return body;
        };
        return sprite;
      }) as never,
    },
  };
  return scene;
}

/** A minimal shipped enemy for the spawn, death and pooling paths. */
export function enemyDefFor(
  behavior: EnemyBehaviorId,
  defId: string,
): EnemyDef {
  return {
    hp: 12,
    speedWu: 40,
    damage: 4,
    damageType: "impact",
    weight: 10,
    challengeRating: 1,
    behavior,
    textureKey: `enemy_${defId}`,
    displayName: defId,
    bodyRadiusWu: 12,
    combat: shippedEnemyCombatForBehavior(behavior, defId),
  };
}
