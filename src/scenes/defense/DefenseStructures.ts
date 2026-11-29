import type Phaser from "phaser";
import { DEFENSE_RENDER_DEPTH, type DefenseObstacleRect } from "../../config";
import {
  STRUCTURE_TEXTURE,
  structureArtKey,
  structureBodyTexture,
} from "../../content/structureAssets";
import type { SaveGame } from "../../core/save/saveTypes";
import {
  getStructuresConfig,
  hasStructuresConfig,
} from "../../structures/structuresConfig";
import type { PlacedStructure } from "../../structures/structureTypes";
import type { StructureEndState } from "../../structures/structureNightEnd";
import type { DefenseRunSetup } from "./DefenseRunSetup";
import {
  createStructureRuntimes,
  damageStructureRuntime,
  type StructureRuntime,
  solidStructures,
  structureNavRects,
} from "../../structures/structureRuntime";
import { createDefenseObstacleCollider } from "../../world/defenseObstacleBlocker";
import type { NavStructureRect } from "../../pathfinding/grid";
import {
  createNavBreach,
  hpBucket,
  type EnemyBreachInfo,
  type NavBreachField,
} from "../../structures/breach";

type StructureEntry = {
  runtime: StructureRuntime;
  art: Phaser.GameObjects.Image | Phaser.GameObjects.Rectangle;
  collider: Phaser.GameObjects.Rectangle | null;
  blocker: DefenseObstacleRect | null;
};

export type DefenseStructuresInput = {
  scene: Phaser.Scene;
  runtimes: StructureRuntime[];
  obstacleGroup: Phaser.Physics.Arcade.StaticGroup;
  /** The run's live blocker list: footprints are appended and spliced out in place. */
  obstacleBlockers: DefenseObstacleRect[];
  registerWorld: (go: Phaser.GameObjects.GameObject) => void;
  /** Breach cost-model input per enemy kind (undefined: the kind never breaches). */
  enemyBreachInfo: (defId: string) => EnemyBreachInfo | undefined;
  /** A solid structure fell: rebuild the nav grid and re-path (set by the scene). */
  onSolidDestroyed: (runtime: StructureRuntime) => void;
  /**
   * True only for the real campaign night: its end state (HP, charges, ruins,
   * wear) is written back to the save. Debug-mode copies never persist.
   */
  persists: boolean;
};

/** Night-time structures: art, Arcade colliders, HP. Pure rules live in `src/structures/`. */
export class DefenseStructures {
  readonly runtimes: StructureRuntime[];
  /** Whether the night-end state goes back to the saved base layout. */
  readonly persists: boolean;
  /** Solid runtimes in nav order (`breakId - 1`). */
  readonly solids: StructureRuntime[];
  private readonly entries = new Map<string, StructureEntry>();
  private readonly input: DefenseStructuresInput;
  /** Summed dps of enemies bashing each solid (nav order) as of the last `endTick`. */
  private attackers: number[];
  private attackersNext: number[];
  private readonly hpBuckets: number[];
  private field: NavBreachField | null = null;

  constructor(input: DefenseStructuresInput) {
    this.input = input;
    this.runtimes = input.runtimes;
    this.persists = input.persists;
    this.solids = solidStructures(input.runtimes);
    this.attackers = this.solids.map(() => 0);
    this.attackersNext = this.solids.map(() => 0);
    this.hpBuckets = this.solids.map((r) => hpBucket(r.hp, r.hpMax));
    for (const runtime of this.runtimes) this.create(runtime);
  }

  get(uid: string): StructureRuntime | undefined {
    return this.entries.get(uid)?.runtime;
  }

  /** Footprints for the nav grid (`null` for fallen solids keeps `breakId` indices stable). */
  navRects(): (NavStructureRect | null)[] {
    return structureNavRects(this.solids);
  }

  /** `breakId` (1-based) of a solid structure, or 0. */
  breakIdOf(uid: string): number {
    const i = this.solids.findIndex((s) => s.uid === uid);
    return i < 0 ? 0 : i + 1;
  }

  /**
   * Breach cost source for a freshly built nav grid. Replaces the previous
   * field, so grids rebuilt after a structure falls never share cached costs.
   */
  createBreachField(): NavBreachField | undefined {
    if (this.solids.length === 0 || !hasStructuresConfig()) return undefined;
    this.field = createNavBreach({
      cfg: getStructuresConfig().breach,
      structures: this.solids,
      attackersDps: () => this.attackers,
      infoFor: this.input.enemyBreachInfo,
    });
    return this.field;
  }

  /** Breach info (threshold, hit damage, dps) for an enemy kind. */
  breachInfo(defId: string): EnemyBreachInfo | undefined {
    return this.input.enemyBreachInfo(defId);
  }

  /** Start collecting attacker dps for the coming enemy tick. */
  beginTick(): void {
    this.attackersNext.fill(0);
  }

  /** An enemy is mid-swing on a structure this tick. */
  noteAttacker(uid: string, dps: number): void {
    const i = this.solids.findIndex((s) => s.uid === uid);
    if (i >= 0) this.attackersNext[i]! += dps;
  }

  /** Publish attacker dps; costs rebuild only when a count really changed. */
  endTick(): void {
    let changed = false;
    for (let i = 0; i < this.attackers.length; i++) {
      if (
        Math.round(this.attackers[i]!) !== Math.round(this.attackersNext[i]!)
      ) {
        changed = true;
      }
    }
    const prev = this.attackers;
    this.attackers = this.attackersNext;
    this.attackersNext = prev;
    if (changed) this.field?.invalidate();
  }

  /** Final HP / charges / alive flag of every structure (index order of the saved layout). */
  endStates(): StructureEndState[] {
    return this.runtimes.map((r) => ({
      uid: r.uid,
      hp: r.hp,
      charges: r.charges,
      alive: r.alive,
    }));
  }

  /** Damage a structure; true when it was destroyed by this hit. */
  damage(uid: string, amount: number): boolean {
    const entry = this.entries.get(uid);
    if (!entry) return false;
    const { runtime } = entry;
    const destroyed = damageStructureRuntime(runtime, amount);
    const solidIndex = runtime.solid ? this.solids.indexOf(runtime) : -1;
    if (solidIndex >= 0) {
      const bucket = hpBucket(runtime.hp, runtime.hpMax);
      if (bucket !== this.hpBuckets[solidIndex]) {
        this.hpBuckets[solidIndex] = bucket;
        this.field?.invalidate();
      }
    }
    if (destroyed) {
      this.onDestroyed(entry);
    } else if (runtime.alive) {
      this.refreshArt(entry);
      this.flash(entry);
    }
    return destroyed;
  }

  private create(runtime: StructureRuntime): void {
    const { scene } = this.input;
    const { rect } = runtime;
    const key = structureBodyTexture(runtime.typeId, runtime.level);
    const depth = runtime.solid
      ? DEFENSE_RENDER_DEPTH.structure
      : DEFENSE_RENDER_DEPTH.structureFloor;
    let art: StructureEntry["art"];
    if (key && scene.textures.exists(key)) {
      art = scene.add.image(rect.x, rect.y, key).setDisplaySize(rect.w, rect.h);
    } else {
      // Placeholder until the type's art lands (or in tests without textures).
      art = scene.add.rectangle(rect.x, rect.y, rect.w, rect.h, 0x6b4f2a);
      art.setStrokeStyle(2, 0x2a1d0e);
    }
    art.setDepth(depth);
    this.input.registerWorld(art);
    const entry: StructureEntry = {
      runtime,
      art,
      collider: null,
      blocker: null,
    };
    this.entries.set(runtime.uid, entry);

    if (!runtime.alive) {
      this.showRuin(entry);
      return;
    }
    if (runtime.solid) {
      const blocker: DefenseObstacleRect = { ...rect };
      const collider = createDefenseObstacleCollider(
        scene,
        blocker,
        DEFENSE_RENDER_DEPTH.structure - 1,
      );
      this.input.registerWorld(collider);
      this.input.obstacleGroup.add(collider);
      this.input.obstacleBlockers.push(blocker);
      entry.collider = collider;
      entry.blocker = blocker;
    }
    this.refreshArt(entry);
  }

  /** Swap to the cracked sprite once a palisade is below half HP. */
  private refreshArt(entry: StructureEntry): void {
    const { runtime, art } = entry;
    if (!("setTexture" in art)) return;
    const key = structureArtKey({
      typeId: runtime.typeId,
      level: runtime.level,
      hp: runtime.hp,
      hpMax: runtime.hpMax,
      ruined: false,
    });
    if (key && this.input.scene.textures.exists(key)) art.setTexture(key);
  }

  private flash(entry: StructureEntry): void {
    const { art } = entry;
    if (!("setTint" in art)) return;
    art.setTint(0xffb0a0);
    this.input.scene.time.delayedCall(70, () => {
      if (art.active) art.clearTint();
    });
  }

  private showRuin(entry: StructureEntry): void {
    const { scene } = this.input;
    const { art } = entry;
    art.setDepth(DEFENSE_RENDER_DEPTH.structureFloor);
    if ("setTexture" in art && scene.textures.exists(STRUCTURE_TEXTURE.ruin)) {
      art.setTexture(STRUCTURE_TEXTURE.ruin);
      art.clearTint();
    } else {
      art.setAlpha(0.35);
    }
  }

  private onDestroyed(entry: StructureEntry): void {
    const { obstacleGroup, obstacleBlockers, onSolidDestroyed } = this.input;
    if (entry.collider) {
      obstacleGroup.remove(entry.collider, true, true);
      entry.collider = null;
    }
    if (entry.blocker) {
      const i = obstacleBlockers.indexOf(entry.blocker);
      if (i >= 0) obstacleBlockers.splice(i, 1);
      entry.blocker = null;
    }
    this.showRuin(entry);
    if (entry.runtime.solid) onSolidDestroyed(entry.runtime);
  }
}

export type RunStructuresInput = Omit<
  DefenseStructuresInput,
  "runtimes" | "persists"
> & {
  save: SaveGame;
  setup: Pick<DefenseRunSetup, "endless" | "wavePlanner">;
};

/** Structures a run starts with: the saved base layout on a campaign night. */
export function placedStructuresForRun(
  setup: Pick<DefenseRunSetup, "endless" | "wavePlanner">,
  save: SaveGame,
): readonly PlacedStructure[] {
  if (setup.endless || setup.wavePlanner) return [];
  return save.defense.structures;
}

/** Create the run's structures, or null when there are none (or no config). */
export function createRunStructures(
  input: RunStructuresInput,
): DefenseStructures | null {
  const placed = placedStructuresForRun(input.setup, input.save);
  if (placed.length === 0 || !hasStructuresConfig()) return null;
  const runtimes = createStructureRuntimes(
    getStructuresConfig(),
    placed,
    input.scene.registry,
  );
  return new DefenseStructures({
    ...input,
    runtimes,
    persists: !input.setup.endless && !input.setup.wavePlanner,
  });
}
