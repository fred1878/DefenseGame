import type Phaser from "phaser";
import { flashSpriteTint } from "../../combat/fx/HitFlash";
import type { DamageHit } from "../../combat/rules/DamageSystem";
import { destroyArrowRainTelegraph } from "../../combat/fx/ArrowRainTelegraph";
import type { DataStore, EnemyDef } from "../../core/data/DataStore";
import {
  reconfigureEnemyInstance,
  spawnEnemy,
  type EnemyInstance,
} from "../../entities/Enemy";
import { cancelEnemyMeleeFxTimer } from "../../combat/fx/enemyMeleeFxSchedule";
import { enemySpriteDisplaySize } from "../../content/enemySpriteSheets";
import { worldDisplayPx } from "../../config/worldScale";
import { defenseHalfHeight, defenseHalfWidth } from "../../config/defense";
import { hideEliteAura, syncEliteEnemyLook } from "./EliteEnemyFx";
import { applyEliteModifier } from "../../core/eliteModifiers";
import {
  destroyEnemyNameplate,
  stashEnemyNameplateForPool,
} from "../../ui/hud/enemyNameplate";
import { splitChildren } from "../../combat/enemySplit";
import { isE2EEnabled } from "../../e2e/e2eMode";
import {
  recordEnemyChildSpawned,
  recordEnemySpawned,
} from "../../e2e/enemyTally";

export type DefenseEnemySpawnerHooks = {
  onRemovedFromPlay: () => void;
  onFocusEnemy: (id: string) => void;
};

export type DefenseEnemySpawnerHost = {
  scene: Phaser.Scene;
  dataStore: DataStore;
  enemies: EnemyInstance[];
  enemyGroup: Phaser.Physics.Arcade.Group;
  hooks: DefenseEnemySpawnerHooks;
  maskWorldObject?: (go: Phaser.GameObjects.GameObject) => void;
  notifyDamaged?: (
    enemy: EnemyInstance,
    amount: number,
    hit: DamageHit,
    crit?: boolean,
  ) => void;
  /** An enemy joined the field, with its wave group (null: no plan). */
  notifySpawned?: (defId: string, name: string, wave: number | null) => void;
  /** A killing blow on an enemy; credited to what landed it. */
  notifyKilled?: (hit: DamageHit, defId: string) => void;
  /** An elite with a death blast died (see `core/eliteModifiers.ts`). */
  onEliteDeathBlast?: (enemy: EnemyInstance, def: EnemyDef) => void;
  /** Night weaken and plague resist applied to the spawned def. */
  scaleSpawnDef?: (def: EnemyDef, defId: string) => EnemyDef;
};

type SceneEnemyPool = {
  inactive: EnemyInstance[];
  serial: number;
};

const sceneEnemyPools = new WeakMap<Phaser.Scene, SceneEnemyPool>();

function enemyPoolFor(scene: Phaser.Scene): SceneEnemyPool {
  let pool = sceneEnemyPools.get(scene);
  if (!pool) {
    pool = { inactive: [], serial: 0 };
    sceneEnemyPools.set(scene, pool);
  }
  return pool;
}

function nextDefenseEnemyId(scene: Phaser.Scene): string {
  const pool = enemyPoolFor(scene);
  pool.serial += 1;
  return `e_${pool.serial}`;
}

/**
 * Take a pooled shell that is no longer in `host.enemies`. Shells are pooled as
 * they leave the live list, so this should always pass; the check stays as a cheap
 * invariant, because handing a listed shell to a spawn would put one object in
 * `host.enemies` twice and it would then be updated twice per frame.
 */
function takePooledEnemy(
  host: DefenseEnemySpawnerHost,
): EnemyInstance | undefined {
  const inactive = enemyPoolFor(host.scene).inactive;
  for (let i = inactive.length - 1; i >= 0; i--) {
    const candidate = inactive[i]!;
    if (host.enemies.includes(candidate)) continue;
    inactive.splice(i, 1);
    return candidate;
  }
  return undefined;
}

/**
 * Take an enemy out of play on death: cancel its timers and telegraphs, stop its
 * body, hide it and stash its nameplate. The shell is deliberately **not** pooled
 * here — it is still in `run.enemies` until `filterDeadEnemies()` drops it, and a
 * spawn in between must not get the same object back (see `takePooledEnemy`).
 */
export function retireDefenseEnemy(
  host: DefenseEnemySpawnerHost,
  enemy: EnemyInstance,
): void {
  cancelEnemyMeleeFxTimer(enemy.combat);
  destroyArrowRainTelegraph(enemy.arrowRain?.telegraph);
  destroyArrowRainTelegraph(enemy.lobber?.telegraph);
  if (enemy.arrowRain) enemy.arrowRain.telegraph = undefined;
  if (enemy.lobber) enemy.lobber.telegraph = undefined;

  hideEliteAura(enemy);
  const body = enemy.sprite.body as Phaser.Physics.Arcade.Body | null;
  body?.stop();
  if (body) body.enable = false;
  enemy.sprite.setActive(false).setVisible(false);
  host.enemyGroup.remove(enemy.sprite);
  stashEnemyNameplateForPool(enemy.nameplate, host.scene);
}

/**
 * Return a retired shell to the scene pool. `filterDeadEnemies()` calls this as it
 * drops the enemy from `run.enemies`: pooling at departure rather than at death
 * keeps the pool and the live list in agreement for every kill path.
 */
export function poolDefenseEnemy(
  host: DefenseEnemySpawnerHost,
  enemy: EnemyInstance,
): void {
  enemyPoolFor(host.scene).inactive.push(enemy);
  host.hooks.onRemovedFromPlay();
}

/** Destroy every pooled enemy shell when the defense scene shuts down. */
export function destroyDefenseEnemyPool(scene: Phaser.Scene): void {
  const pool = sceneEnemyPools.get(scene);
  if (!pool) return;
  for (const enemy of pool.inactive) {
    destroyArrowRainTelegraph(enemy.arrowRain?.telegraph);
    destroyArrowRainTelegraph(enemy.lobber?.telegraph);
    enemy.sprite.destroy();
    destroyEnemyNameplate(enemy.nameplate);
  }
  pool.inactive.length = 0;
  sceneEnemyPools.delete(scene);
}

export function enemyDefById(store: DataStore, defId: string): EnemyDef {
  const def = store.enemies[defId];
  if (!def) {
    throw new Error(`enemies.json must define "${defId}" before spawning`);
  }
  return def;
}

/** Spawn one enemy into the defense scene lists. */
export function spawnDefenseEnemyAt(
  host: DefenseEnemySpawnerHost,
  x: number,
  y: number,
  def?: EnemyDef,
  defId = "grunt",
  hpOverride?: number,
  wave: number | null = null,
  /** A splitter's child: attributed to `defId` but not counted as a body. */
  waveBody = true,
): void {
  const base = def ?? enemyDefById(host.dataStore, defId);
  const withHp = hpOverride !== undefined ? { ...base, hp: hpOverride } : base;
  const spawnDef = host.scaleSpawnDef
    ? host.scaleSpawnDef(withHp, defId)
    : withHp;
  const id = nextDefenseEnemyId(host.scene);
  let enemy!: EnemyInstance;
  const onDeath = () => {
    if (spawnDef.eliteModifier === "volatile") {
      host.onEliteDeathBlast?.(enemy, spawnDef);
    }
    // Splitter lines break into smaller bodies. The child def carries one less
    // split depth, so the chain ends without a depth argument on the spawn. A
    // child also drops the elite levers: a split cannot clone a volatile blast
    // or an armour buff.
    const split = enemy.combatTuning.split;
    if (split) {
      const children = splitChildren(
        base,
        split,
        enemy.sprite.x,
        enemy.sprite.y,
        host.scene.registry,
      );
      for (const child of children) {
        spawnDefenseEnemyAt(
          host,
          child.x,
          child.y,
          child.def,
          defId,
          undefined,
          wave,
          false,
        );
      }
    }
    retireDefenseEnemy(host, enemy);
  };
  const onTap = () => host.hooks.onFocusEnemy(id);
  const pooled = takePooledEnemy(host);
  if (pooled) {
    enemy = pooled;
    reconfigureEnemyInstance(
      enemy,
      host.scene,
      id,
      x,
      y,
      spawnDef,
      defId,
      onDeath,
      onTap,
    );
  } else {
    enemy = spawnEnemy(host.scene, id, x, y, spawnDef, defId, onDeath, onTap);
  }

  // A road wave spawns past the field edge, off camera: flag it so the enemy
  // tick lets it walk in instead of clamping it to the edge on the first frame.
  enemy.enteringField =
    Math.abs(x) > defenseHalfWidth(host.scene.registry) ||
    Math.abs(y) > defenseHalfHeight(host.scene.registry);

  enemy.damageable.onDamaged = (amount, hit, crit) => {
    flashSpriteTint(host.scene, enemy.sprite, hit.type);
    host.notifyDamaged?.(enemy, amount, hit, crit);
    // `onDeath` carries no hit, so credit the killing blow here: the enemy's
    // HP is already at zero and `alive` flips just after this hook.
    if (enemy.damageable.hp <= 0) host.notifyKilled?.(hit, defId);
  };
  // Elite bonus levers (armour, speed) must be in place before the first tick.
  applyEliteModifier(enemy, spawnDef);
  // Elites read as elite before their nameplate is read: bigger + amber aura.
  syncEliteEnemyLook(
    host.scene,
    enemy,
    spawnDef.elite === true,
    worldDisplayPx(
      enemySpriteDisplaySize(spawnDef.textureKey),
      host.scene.registry,
    ),
    host.maskWorldObject,
  );
  if (isE2EEnabled()) {
    if (waveBody) recordEnemySpawned(defId, id);
    else recordEnemyChildSpawned(defId, id);
  }
  host.notifySpawned?.(defId, base.displayName, wave);
  host.enemyGroup.add(enemy.sprite);
  host.maskWorldObject?.(enemy.sprite);
  host.maskWorldObject?.(enemy.nameplate.container);
  host.enemies.push(enemy);
}
