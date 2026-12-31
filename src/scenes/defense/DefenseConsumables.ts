import { UI_FONT_FAMILY } from "../../ui/layout/uiTextStyle";
import type Phaser from "phaser";
import { worldDisplayPx } from "../../config/worldScale";
import { tuning } from "../../tuning/gameTuning";
import {
  DEFENSE_RENDER_DEPTH,
  DEFENSE_UI_DEPTH,
} from "../../config/renderDepth";
import { PALETTE_CSS } from "../../ui/theme/uiPalette";
import {
  applyHealAmount,
  applySpellBlastAt,
} from "../../combat/rules/SpellEffects";
import type { EnemySpellStatusMap } from "../../combat/rules/enemySpellStatus";
import type { SaveGame } from "../../core/save/saveTypes";
import type { Player } from "../../entities/Player";
import {
  consumableButtonState,
  consumableKindForKey,
  pickBombTarget,
} from "../../gear/consumableUse";
import {
  bombBlastSpellDef,
  quickConsumable,
  spendConsumable,
} from "../../gear/consumables";
import type { BombDef, ConsumableKind } from "../../gear/consumableTypes";
import {
  gearBombDamageMult,
  gearBombKnockbackMult,
  gearBombRadiusMult,
  gearBombRangeMult,
  gearSpellDamageMult,
} from "../../gear/gearRuntime";
import { talentCombatAbilities } from "../../talents/talentCombat";
import type { TouchButtonHandle } from "../../ui/touch/touchButton";
import type { NavGrid } from "../../pathfinding/grid";
import { solidBlocks, targetsInSight } from "./DefenseEnemyTargets";

type EnemyTarget = Parameters<typeof applySpellBlastAt>[4][number];

export type DefenseConsumablesHost = {
  scene: Phaser.Scene;
  save: SaveGame;
  player: Player;
  potionBtn: TouchButtonHandle;
  bombBtn: TouchButtonHandle;
  enemyTargets: () => EnemyTarget[];
  /** Nav grid (rocks + standing solids) for sight checks; absent in tests. */
  sightGrid?: (() => NavGrid) | undefined;
  focusEnemyId: () => string | null;
  enemySpellStatus: () => EnemySpellStatusMap;
  wu: (n: number) => number;
  flashNova: (
    x: number,
    y: number,
    r: number,
    def: { blastTextureKey: string },
  ) => void;
  registerWorldDraw: (go: Phaser.GameObjects.GameObject) => void;
  registerUiDraw: (go: Phaser.GameObjects.GameObject) => void;
  /** False once the night has ended or a modal pauses play. */
  canAct: () => boolean;
  /** Called after a charge is spent (e.g. persist a shared save). */
  onUsed?: (() => void) | undefined;
};

/**
 * Potion / bomb HUD buttons and Q / E hotkeys. Charges are spent on the run
 * save, which night end and run exit persist.
 */
export class DefenseConsumables {
  private readyAt: Record<ConsumableKind, number> = { heal: 0, bomb: 0 };
  private lastLook = "";
  /** Detonate: when the next bomb becomes empowered (0 = not charging). */
  private empoweredReadyAt = 0;
  /** Red aura shown while Detonate is charged. */
  private aura: Phaser.GameObjects.Ellipse | null = null;
  private readonly onKey = (ev: KeyboardEvent): void => {
    if (ev.repeat) return;
    const kind = consumableKindForKey(ev.key);
    if (kind) this.use(kind);
  };

  constructor(private readonly host: DefenseConsumablesHost) {
    if (typeof window !== "undefined") {
      window.addEventListener("keydown", this.onKey);
    }
    this.refresh(true);
  }

  destroy(): void {
    if (typeof window !== "undefined") {
      window.removeEventListener("keydown", this.onKey);
    }
    this.aura?.destroy();
    this.aura = null;
  }

  /** Stutter: both consumable cooldowns clear. */
  resetCooldowns(): void {
    this.readyAt = { heal: 0, bomb: 0 };
    this.lastLook = "";
    this.refresh(true);
  }

  /** True once the Detonate charge has finished charging. */
  private detonateReady(now: number): boolean {
    return this.empoweredReadyAt > 0 && now >= this.empoweredReadyAt;
  }

  /**
   * Detonate (Empowered Bomb): multiplier for the next bomb-like blast
   * (consumable bomb or Powder Keg talent). Spends the charge when ready.
   */
  spendDetonateEmpower(now: number): number {
    const ability = talentCombatAbilities().empoweredBomb;
    if (!ability || !this.detonateReady(now)) return 1;
    this.empoweredReadyAt = now + ability.cooldownMs;
    this.aura?.setVisible(false);
    return ability.multiplier;
  }

  /**
   * Per-frame Detonate charge and aura. The first learned frame starts the
   * countdown; spending the charge starts the next one.
   */
  update(now: number): void {
    const ability = talentCombatAbilities().empoweredBomb;
    if (!ability) {
      this.empoweredReadyAt = 0;
      this.aura?.destroy();
      this.aura = null;
      return;
    }
    if (this.empoweredReadyAt <= 0) {
      this.empoweredReadyAt = now + ability.cooldownMs;
    }
    const ready = this.detonateReady(now) && this.host.canAct();
    if (!ready) {
      this.aura?.setVisible(false);
      return;
    }
    const h = this.host;
    if (!this.aura) {
      const r = h.wu(30);
      this.aura = h.scene.add
        .ellipse(0, 0, r * 2, r * 1.2, 0xff2a2a, 0.18)
        .setDepth(DEFENSE_RENDER_DEPTH.player - 0.5);
      h.registerWorldDraw(this.aura);
    }
    this.aura
      .setVisible(true)
      .setPosition(h.player.sprite.x, h.player.sprite.y)
      .setAlpha(0.14 + 0.08 * Math.sin(now / 140));
  }

  use(kind: ConsumableKind): void {
    const h = this.host;
    if (!h.canAct()) return;
    const now = h.scene.time.now;
    if (now < this.readyAt[kind]) return;
    const def = quickConsumable(h.save, kind);
    if (!def) return;
    if (kind === "heal") {
      const d = h.player.damageable;
      if (d.hp >= d.maxHp) {
        this.toast("Already at full HP");
        return;
      }
      applyHealAmount(d, def.healHp!);
    } else {
      const spell = bombBlastSpellDef(def)!;
      const bomb = def.bomb!;
      const empoweredMul = this.spendDetonateEmpower(now);
      const radiusWu = bomb.radiusWu * gearBombRadiusMult();
      const blast = {
        ...spell,
        blastRadiusWu: radiusWu,
        blastKnockbackWu: bomb.knockbackWu * gearBombKnockbackMult(),
      };
      const from = { x: h.player.sprite.x, y: h.player.sprite.y };
      // Only a body in the player's line of sight can be the bomb's target.
      const targets = targetsInSight(
        h.sightGrid?.(),
        from.x,
        from.y,
        h.enemyTargets(),
      );
      const target = pickBombTarget(
        from,
        targets,
        h.focusEnemyId(),
        h.wu(bomb.rangeWu * gearBombRangeMult()),
      );
      if (!target) {
        this.toast("No enemy in range");
        return;
      }
      const landing = { x: target.x, y: target.y };
      this.throwBomb(from, landing, bomb, () => {
        applySpellBlastAt(
          h.scene,
          landing.x,
          landing.y,
          blast,
          h.enemyTargets(),
          gearSpellDamageMult(blast) * gearBombDamageMult() * empoweredMul,
          h.enemySpellStatus(),
          undefined,
          // The landing point is the blast center for cover.
          (x0, y0, x1, y1) => solidBlocks(h.sightGrid?.(), x0, y0, x1, y1),
        );
        h.flashNova(landing.x, landing.y, h.wu(radiusWu), {
          blastTextureKey: bomb.blast,
        });
      });
    }
    const spent = spendConsumable(h.save, def.id);
    if (spent) h.save.consumables = spent.consumables;
    this.readyAt[kind] = now + def.cooldownMs;
    this.refresh(true);
    h.onUsed?.();
  }

  private throwBomb(
    from: { x: number; y: number },
    to: { x: number; y: number },
    bomb: BombDef,
    onLand: () => void,
  ): void {
    const texture = bomb.projectile;
    const scene = this.host.scene;
    if (!scene.textures.exists(texture)) {
      onLand();
      return;
    }
    const sprite = scene.add.image(from.x, from.y, texture).setDepth(900);
    const actor = worldDisplayPx(1, scene.registry);
    sprite.setScale(sprite.scaleX * actor, sprite.scaleY * actor);
    this.host.registerWorldDraw(sprite);
    scene.tweens.add({
      targets: sprite,
      x: to.x,
      y: to.y,
      angle: 360,
      duration: bomb.throwMs,
    });
    scene.time.delayedCall(bomb.throwMs, () => {
      sprite.destroy();
      onLand();
    });
  }

  private toast(message: string): void {
    const { scene, potionBtn } = this.host;
    const t = scene.add
      .text(potionBtn.container.x, potionBtn.container.y - 40, message, {
        fontFamily: UI_FONT_FAMILY,
        fontSize: "20px",
        color: PALETTE_CSS.amber200,
      })
      .setOrigin(0, 1)
      .setScrollFactor(0)
      .setDepth(DEFENSE_UI_DEPTH.nightEnd);
    this.host.registerUiDraw(t);
    const feel = tuning("gameplay").feel;
    scene.tweens.add({
      targets: t,
      alpha: 0,
      y: t.y - feel.consumableToastRisePx,
      delay: feel.consumableToastHoldMs,
      duration: feel.consumableToastFadeMs,
      onComplete: () => t.destroy(),
    });
  }

  /** Update labels / visibility (cheap: only touches objects when the look changes). */
  refresh(force = false): void {
    const h = this.host;
    const now = h.scene.time.now;
    const active = h.canAct();
    const state = (kind: ConsumableKind) => {
      const s = consumableButtonState(h.save, kind, now, this.readyAt[kind]);
      return active ? s : { ...s, visible: false };
    };
    const heal = state("heal");
    const bomb = state("bomb");
    const look = JSON.stringify([heal, bomb]);
    if (!force && look === this.lastLook) return;
    this.lastLook = look;
    apply(h.potionBtn, heal);
    apply(h.bombBtn, bomb);
  }
}

function apply(
  btn: TouchButtonHandle,
  s: { visible: boolean; enabled: boolean; label: string },
): void {
  btn.setLabel(s.label);
  btn.container.setVisible(s.visible);
  btn.container.setAlpha(s.enabled ? 1 : 0.5);
  if (s.visible) btn.container.setInteractive();
  else btn.container.disableInteractive();
}
