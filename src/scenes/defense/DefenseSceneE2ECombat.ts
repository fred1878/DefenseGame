import Phaser from "phaser";
import { PALETTE_CSS } from "../../ui/theme/uiPalette";
import type { AttackMode } from "../../config";
import { spellById } from "../../content/spells";
import {
  spellCastMs,
  spellRequiresStationary,
} from "../../content/spellTargeting";
import {
  applyDamage,
  enemyHit,
  worldHit,
} from "../../combat/rules/DamageSystem";
import { playerIncomingDamageMult } from "../../combat/rules/shadowformRuntime";
import { syncFrostArmorDefenseClock } from "./frostArmorDefense";
import { setShowHitboxes, setShowTouchInput } from "../../debug/DebugState";
import type { DefenseScene } from "../DefenseScene";
import { fixedStepActive } from "../../e2e/fixedStep";
import { E2E_WALL_HP_OVERRIDE_KEY } from "../../e2e/wallHpOverride";
import { refreshDefenseEnemyTargets } from "./DefenseEnemyTargets";
import { showEnemyMeleeSwipe } from "../../combat/fx/MeleeSwipeFx";
import {
  enemyMeleeFxSpec,
  enemyMeleeFxTransform,
} from "../../content/meleeFxAssets";
import {
  playBlinkArriveFx,
  playBlinkDepartFx,
} from "../../combat/fx/SpellBlinkFx";
import { showFlashHealPulseFx } from "../../combat/fx/SpellFlashHealFx";
import { SpellHealChannelFx } from "../../combat/fx/SpellHealChannelFx";
import {
  applyShadowBoltOrigin,
  type ShadowBoltPvfxClip,
} from "../../combat/fx/shadowBoltPvfxOrigin";
import { DEFENSE_RENDER_DEPTH } from "../../config";
import {
  PVFX_FX_ASSETS,
  PVFX_TEXTURE,
  registerCombatPvfxAnimations,
} from "../../content/combatPvfxAssets";
import type { SpellBar } from "../../ui/hud/SpellBar";
import {
  interactiveObjectScreenRect,
  isTouchButtonVisuallyPressed,
} from "../../ui/touch/touchButton";
import {
  gearActiveAbilities,
  gearActiveCooldownRemaining,
  gearUseActiveAbility,
} from "../../gear/gearRuntime";
import { setTalentAbilities } from "../../talents/talentCombat";
import { emptyAbilities } from "../../talents/talentAbilities";
import { enemySpellStatusBuffEntries } from "../../ui/hud/enemySpellStatusHud";
import type { DefenseSceneE2eDelegate } from "./DefenseSceneE2ETypes";
import type { ReportTab } from "../../ui/panels/NightReportPanel";

/** E2E hooks: readiness, input, combat, enemies, night/endless state, tap targets. */

export function defenseSceneE2eIsReady(
  scene: DefenseSceneE2eDelegate,
): boolean {
  return Boolean(scene.run.player?.sprite);
}

export function defenseSceneE2eBottomChromeTextureKey(): string | null {
  return null;
}

export function defenseSceneE2eSetStick(
  scene: DefenseSceneE2eDelegate,
  dx: number,
  dy: number,
): void {
  scene.run.stick.setE2eOverride(dx, dy);
}

export function defenseSceneE2ePlayerPosition(scene: DefenseSceneE2eDelegate): {
  x: number;
  y: number;
} {
  return { x: scene.run.player.sprite.x, y: scene.run.player.sprite.y };
}

export function defenseSceneE2eAttackPhase(
  scene: DefenseSceneE2eDelegate,
): string {
  return scene.run.player.attackPhaseNow;
}

/**
 * Melee swings started this run, a monotone count. A slow frame that runs the
 * whole swing in one step still shows up here, unlike `attackPhase`.
 */
export function defenseSceneE2eMeleeSwingCount(
  scene: DefenseSceneE2eDelegate,
): number {
  return scene.run.player.meleeSwings;
}

/**
 * Spell cast state for the win-model bot's full-cast mode: the spell being
 * cast (windup or channel) and the auto-cast windup spells off cooldown.
 */
export function defenseSceneE2eSpellCastState(scene: DefenseSceneE2eDelegate): {
  activeSpellId: string | null;
  phase: "windup" | "channeling" | null;
  readyWindupSpellIds: string[];
} {
  const caster = scene.run.spellCaster;
  const auto = new Set(scene.run.save.spellBar.autoCastSpellIds);
  const readyWindupSpellIds = scene.run.save.spellBar.slots.filter((id) => {
    const def = id && auto.has(id) ? spellById(id) : undefined;
    return (
      !!def &&
      spellRequiresStationary(def) &&
      caster.getCooldownRemaining(id) <= 0
    );
  });
  return {
    activeSpellId: caster.getActiveSpellId(),
    phase: caster.getCastPhase(),
    readyWindupSpellIds,
  };
}

/** Player attack mode as cycled by the MEL/RNG/AUTO toggle. */
export function defenseSceneE2eAttackMode(
  scene: DefenseSceneE2eDelegate,
): string {
  return scene.run.player.mode;
}

/**
 * Lightning Shield: buff time left and the melee charges it can still answer.
 * Charges read 0 once the buff has ended.
 */
export function defenseSceneE2eLightningShieldState(
  scene: DefenseSceneE2eDelegate,
): { active: boolean; remainingMs: number; charges: number } {
  const remainingMs = Math.max(
    0,
    scene.run.lightningShieldEndsAt - scene.time.now,
  );
  const active = remainingMs > 0;
  return {
    active,
    remainingMs,
    charges: active ? scene.run.lightningShieldCharges : 0,
  };
}

/** Stun time left for each living enemy, in spawn order (0 = not stunned). */
export function defenseSceneE2eLivingEnemyStunMs(
  scene: DefenseSceneE2eDelegate,
): number[] {
  return scene.run.enemies
    .filter((e) => e.damageable.alive)
    .map((e) => scene.run.enemySpellStatus.stunRemainingMs(e.id));
}

/** Current HP of every living enemy, in spawn order. */
export function defenseSceneE2eLivingEnemyHps(
  scene: DefenseSceneE2eDelegate,
): number[] {
  return scene.run.enemies
    .filter((e) => e.damageable.alive)
    .map((e) => e.damageable.hp);
}

/** Set the MEL/RNG/AUTO mode without attacking (validation bot). */
export function defenseSceneE2eSetAttackMode(
  scene: DefenseSceneE2eDelegate,
  mode: AttackMode,
): void {
  scene.run.player.setAttackMode(mode);
  scene.refreshModeToggle(mode);
}

/** World position and HP of every living enemy, in spawn order (bot steering). */
export function defenseSceneE2eLivingEnemyPositions(
  scene: DefenseSceneE2eDelegate,
): Array<{ x: number; y: number; hp: number }> {
  return scene.run.enemies
    .filter((e) => e.damageable.alive)
    .map((e) => ({ x: e.sprite.x, y: e.sprite.y, hp: e.damageable.hp }));
}

export function defenseSceneE2eProjectileCount(
  scene: DefenseSceneE2eDelegate,
): number {
  return scene.run.projectiles.filter((p) => p.sprite.active).length;
}

export type DefenseSceneE2eSpellProjectileSnapshot = {
  spellId: string | null;
  trackEnemyId: string | null;
  talentHitSourceId: string | null;
  x: number;
  y: number;
  vx: number;
  vy: number;
};

/** Active player spell projectiles (tracking probes, Deathless bolts). */
export function defenseSceneE2ePlayerSpellProjectiles(
  scene: DefenseSceneE2eDelegate,
): DefenseSceneE2eSpellProjectileSnapshot[] {
  return scene.run.projectiles
    .filter((p) => p.sprite.active)
    .map((p) => {
      const body = p.sprite.body as Phaser.Physics.Arcade.Body;
      return {
        spellId: p.spellId ?? null,
        trackEnemyId: p.trackEnemyId ?? null,
        talentHitSourceId: p.talentHitSourceId ?? null,
        x: p.sprite.x,
        y: p.sprite.y,
        vx: body.velocity.x,
        vy: body.velocity.y,
      };
    });
}

export function defenseSceneE2eLivingEnemies(
  scene: DefenseSceneE2eDelegate,
): Array<{ id: string; x: number; y: number }> {
  return scene.run.enemies
    .filter((e) => e.damageable.alive)
    .map((e) => ({
      id: e.id,
      x: e.sprite.x,
      y: e.sprite.y,
    }));
}

export function defenseSceneE2eSetFocusEnemyId(
  scene: DefenseSceneE2eDelegate,
  enemyId: string | null,
): void {
  scene.run.targeting.setFocusEnemy(enemyId);
}

/** E2E: jog a living enemy (moving-target homing probes). */
export function defenseSceneE2eOffsetEnemyById(
  scene: DefenseSceneE2eDelegate,
  enemyId: string,
  dx: number,
  dy: number,
): boolean {
  const enemy = scene.run.enemies.find(
    (e) => e.id === enemyId && e.damageable.alive,
  );
  if (!enemy) return false;
  enemy.sprite.setPosition(enemy.sprite.x + dx, enemy.sprite.y + dy);
  const { enemyTargetCache, enemyTargetPool, enemies, wu } = scene.run;
  if (enemyTargetCache && enemyTargetPool) {
    refreshDefenseEnemyTargets(enemies, wu, enemyTargetCache, enemyTargetPool);
  }
  return true;
}

/** Deathless twin bolts for the rest of this defense run (E2E only). */
export function defenseSceneE2ePrimeDeathlessShadowform(
  scene: DefenseSceneE2eDelegate,
): void {
  setTalentAbilities({
    ...emptyAbilities(),
    deathlessShadowform: {
      durationMs: 50_000,
      shadowDamagePct: 100,
      boltPowerPct: 100,
      moveSpeedPct: 8,
    },
  });
  scene.run.shadowformEndsAt = scene.time.now + 50_000;
}

/** Destruction Brittle for frost-spell-hit E2E (no full talent tree). */
export function defenseSceneE2ePrimeBrittleTalent(
  _scene: DefenseSceneE2eDelegate,
): void {
  setTalentAbilities({
    ...emptyAbilities(),
    frostBrittle: { pct: 10, ms: 3000 },
  });
}

/** Affliction strip ids for the focused enemy (Brittle, curse, stun, …). */
export function defenseSceneE2eFocusAfflictionIds(
  scene: DefenseSceneE2eDelegate,
): string[] {
  const focusId = scene.run.targeting.focusEnemyId;
  if (!focusId) return [];
  return enemySpellStatusBuffEntries(focusId, scene.run.enemySpellStatus).map(
    (e) => e.id,
  );
}

/** Phaser sprite tint on a living enemy (`0xffffff` when untinted). */
export function defenseSceneE2eEnemyTintTopLeft(
  scene: DefenseSceneE2eDelegate,
  enemyId: string,
): number | null {
  const enemy = scene.run.enemies.find(
    (e) => e.id === enemyId && e.damageable.alive,
  );
  if (!enemy) return null;
  return enemy.sprite.tintTopLeft;
}

export function defenseSceneE2eEnemyCount(
  scene: DefenseSceneE2eDelegate,
): number {
  return scene.run.enemies.filter((e) => e.damageable.alive).length;
}

export function defenseSceneE2eLivingEnemyDefIds(
  scene: DefenseSceneE2eDelegate,
): string[] {
  return scene.run.enemies
    .filter((e) => e.damageable.alive)
    .map((e) => e.defId);
}

export function defenseSceneE2eWallHp(scene: DefenseSceneE2eDelegate): number {
  return Math.max(0, Math.floor(scene.run.wallHp));
}

/**
 * Pin the wall HP for this run: the value goes into the registry (so the next
 * night start keeps it) and onto the live run, and the frame tick floors it.
 */
export function defenseSceneE2eSetWallHp(
  scene: DefenseSceneE2eDelegate,
  hp: number,
): void {
  const next = Math.max(0, Math.floor(hp));
  scene.registry.set(E2E_WALL_HP_OVERRIDE_KEY, next);
  scene.run.wallHp = next;
  scene.run.wallHpStart = next;
}

/** Drop the wall HP pin so enemy wall damage counts again. */
export function defenseSceneE2eClearWallHpOverride(
  scene: DefenseSceneE2eDelegate,
): void {
  scene.registry.remove(E2E_WALL_HP_OVERRIDE_KEY);
}

/**
 * Melee tap that keeps the facing movement left on the hero, as a real tap
 * does. With no enemy on the field, one spawns in front of the hero so the
 * swing has a target.
 */
export function defenseSceneE2eTapMelee(scene: DefenseSceneE2eDelegate): void {
  scene.run.player.setAttackMode("melee");
  scene.refreshModeToggle("melee");
  if (scene.run.enemies.length === 0) {
    const player = scene.run.player;
    const bearing = player.getFacingAngle();
    scene.spawnEnemyAt(
      player.sprite.x + Math.cos(bearing) * 48,
      player.sprite.y + Math.sin(bearing) * 48,
      undefined,
      "grunt",
      1,
    );
  }
  scene.run.player.tryStartAttack();
}

export function defenseSceneE2eTapRanged(scene: DefenseSceneE2eDelegate): void {
  scene.run.player.setAttackMode("ranged");
  scene.refreshModeToggle("ranged");
  if (scene.run.enemies.length === 0) {
    scene.spawnEnemyAt(
      scene.run.player.sprite.x + 80,
      scene.run.player.sprite.y,
      undefined,
      "grunt",
      1,
    );
  }
  const e = scene.run.enemies[0];
  if (e) scene.run.player.faceToward(e.sprite.x, e.sprite.y);
  scene.run.player.tryStartAttack();
}

export function defenseSceneE2eCastSpellSlot(
  scene: DefenseSceneE2eDelegate,
  slot: number,
): Promise<void> {
  const id = scene.run.save.spellBar.slots[slot];
  if (!id) return Promise.resolve();
  scene.onSpellCastRequest(id);
  const def = spellById(id);
  if (!def) return Promise.resolve();
  const castMs = spellCastMs(def);
  const waitMs =
    def.channelMs > 0 ? def.channelMs + 120 : castMs > 0 ? castMs + 120 : 0;
  if (waitMs <= 0) return Promise.resolve();
  // Fixed-step harness advances time via stepGame; scene.time.delayedCall and
  // game.events "step" do not track that clock in the browser e2e build.
  if (fixedStepActive()) return Promise.resolve();
  return new Promise((resolve) => {
    scene.time.delayedCall(waitMs, () => resolve());
  });
}

export function defenseSceneE2eSpawnEnemy(
  scene: DefenseSceneE2eDelegate,
  offX = 48,
  offY = 0,
): void {
  scene.spawnEnemyAt(
    scene.run.player.sprite.x + offX,
    scene.run.player.sprite.y + offY,
    undefined,
    "grunt",
    5,
  );
}

export function defenseSceneE2eFrostArmorState(
  scene: DefenseSceneE2eDelegate,
): {
  endsAt: number;
  chargesLeft: number;
  absorbPerCharge: number;
  shellFxActive: boolean;
} {
  const run = scene.run;
  return {
    endsAt: run.frostArmorEndsAt,
    chargesLeft: run.frostArmorChargesLeft,
    absorbPerCharge: run.frostArmorAbsorbPerCharge,
    shellFxActive: run.frostArmorShellFx != null,
  };
}

/** Applies a melee swing on the player (shell charges, aegis, gear) like enemy tick. */
export function defenseSceneE2eMeleeHitPlayer(
  scene: DefenseSceneE2eDelegate,
  amount: number,
  attackerId = "e2e_attacker",
): void {
  if (amount <= 0 || scene.run.endlessInfiniteHp) return;
  applyDamage(
    scene.run.player.damageable,
    enemyHit(amount * playerIncomingDamageMult(), "impact", "weapon", "melee", {
      attackerId,
    }),
  );
  syncFrostArmorDefenseClock(scene.run, scene.time.now);
  if (scene.run.player.damageable.hp <= 0) {
    scene.run.player.damageable.alive = false;
    if (scene.isEndlessMode()) {
      scene.endEndlessRun("player");
    } else {
      scene.endNight(false);
    }
  }
}

export function defenseSceneE2eDamagePlayer(
  scene: DefenseSceneE2eDelegate,
  amount: number,
): void {
  if (amount <= 0 || scene.run.endlessInfiniteHp) return;
  applyDamage(
    scene.run.player.damageable,
    enemyHit(amount, "impact", "weapon", "instant"),
  );
  if (scene.run.player.damageable.hp <= 0) {
    scene.run.player.damageable.alive = false;
    if (scene.isEndlessMode()) {
      scene.endEndlessRun("player");
    } else {
      scene.endNight(false);
    }
  }
}

export function defenseSceneE2eIsEndlessMode(
  scene: DefenseSceneE2eDelegate,
): boolean {
  return scene.isEndlessMode();
}

export function defenseSceneE2eEndlessEnemyId(
  scene: DefenseSceneE2eDelegate,
): string | null {
  return scene.run.endlessSelections?.[0]?.enemyId ?? null;
}

export function defenseSceneE2eEndlessEnemyIds(
  scene: DefenseSceneE2eDelegate,
): string[] {
  return (scene.run.endlessSelections ?? []).map((s) => s.enemyId);
}

export function defenseSceneE2eKillAllEnemies(
  scene: DefenseSceneE2eDelegate,
): void {
  for (const e of scene.run.enemies) {
    if (e.damageable.alive) {
      e.damageable.alive = false;
      // The harness ends the night, not the player: a world hit credits no
      // kill-triggered gear or talents.
      e.damageable.onDeath?.(worldHit(e.damageable.hp, "impact", "instant"));
    }
  }
  // Filter rather than truncate, so the killed shells are pooled as they leave.
  scene.run.filterDeadEnemies();
}

export function defenseSceneE2eSetSpawnPlanComplete(
  scene: DefenseSceneE2eDelegate,
  complete = true,
): void {
  scene.run.spawnPlanComplete = complete;
}

export function defenseSceneE2eForceWinNight(
  scene: DefenseSceneE2eDelegate,
): void {
  defenseSceneE2eKillAllEnemies(scene);
  scene.run.spawnPlanComplete = true;
  const living = scene.run.enemies.filter((e) => e.damageable.alive).length;
  if (living === 0 && !scene.run.nightEnded) {
    scene.endNight(true);
  }
}

export function defenseSceneE2eSetManualReturn(
  scene: DefenseSceneE2eDelegate,
  on: boolean,
): void {
  scene.registry.set("e2eManualReturn", on);
}

export function defenseSceneE2eNightEnded(
  scene: DefenseSceneE2eDelegate,
): boolean {
  return scene.run.nightEnded;
}

/** Which night-report board is open (null until the card's link is tapped). */
export function defenseSceneE2eNightReportBoard(
  scene: DefenseSceneE2eDelegate,
): ReportTab | null {
  return scene.run.nightSummary?.e2eReportBoard() ?? null;
}

export function defenseSceneE2eHasReturnButton(
  scene: DefenseSceneE2eDelegate,
): boolean {
  return scene.run.returnToTownBtn !== null;
}

export function defenseSceneE2eHasLeaveEndlessButton(
  scene: DefenseSceneE2eDelegate,
): boolean {
  return (
    Boolean(scene.run.leaveEndlessBtn?.container.visible) &&
    !scene.run.nightEnded
  );
}

export function defenseSceneE2eContractAllyPositions(
  scene: DefenseSceneE2eDelegate,
): Array<{ allyId: string; role: string; x: number; y: number }> {
  return (scene.run.contractAllies?.livingAllies() ?? []).map((ally) => ({
    allyId: ally.allyId,
    role: ally.spec.role,
    x: ally.sprite.x,
    y: ally.sprite.y,
  }));
}

export function defenseSceneE2eAllySquadOrder(
  scene: DefenseSceneE2eDelegate,
): string {
  return scene.run.contractAllies?.currentOrder() ?? "follow";
}

export function defenseSceneE2eGetUiTapTargets(
  scene: DefenseSceneE2eDelegate,
): Record<string, { x: number; y: number }> {
  const centerOf = (
    obj: Phaser.GameObjects.GameObject,
  ): { x: number; y: number } | null => {
    const r = interactiveObjectScreenRect(obj);
    if (!r) return null;
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  };
  const out: Record<string, { x: number; y: number }> = {};
  const atk = centerOf(scene.attackButton);
  if (atk) out["combat-atk"] = atk;
  const mode = centerOf(scene.modeToggle.container);
  if (mode) out["combat-mode"] = mode;
  const auto = centerOf(scene.autoToggle.container);
  if (auto) out["combat-auto"] = auto;
  for (const slot of scene.run.spellBar.e2eSlotTapCenters()) {
    out[`spell-slot-${slot.index}`] = { x: slot.x, y: slot.y };
  }
  const dbg = centerOf(scene.debugBtn.container);
  if (dbg) out["defense-debug"] = dbg;
  for (const [id, btn] of [
    ["defense-potion", scene.potionBtn],
    ["defense-bomb", scene.bombBtn],
  ] as const) {
    if (!btn?.container.visible) continue;
    const c = centerOf(btn.container);
    if (c) out[id] = c;
  }
  const squad = scene.squadOrderBtn?.btn.container;
  if (squad?.visible) {
    const c = centerOf(squad);
    if (c) out["defense-squad-order"] = c;
  }
  scene.run.nightSummary?.e2eTapTargets(out);
  if (scene.run.returnToTownBtn) {
    const ret = centerOf(scene.run.returnToTownBtn.container);
    if (ret) out["defense-return-to-town"] = ret;
  }
  if (scene.run.leaveEndlessBtn?.container.visible) {
    const leave = centerOf(scene.run.leaveEndlessBtn.container);
    if (leave) out["defense-leave-endless"] = leave;
  }
  return out;
}

export function defenseSceneE2eGetSpellSlotHitRects(
  scene: DefenseSceneE2eDelegate,
): ReturnType<SpellBar["e2eSlotHitRects"]> {
  return scene.run.spellBar.e2eSlotHitRects();
}

export function defenseSceneE2eAutoAttackEnabled(
  scene: DefenseSceneE2eDelegate,
): boolean {
  return scene.run.autoAttackEnabled;
}

/** HUD auto-attack toggle without a tap (headless bots). */
export function defenseSceneE2eSetAutoAttackEnabled(
  scene: DefenseSceneE2eDelegate,
  on: boolean,
): void {
  scene.run.autoAttackEnabled = on;
}

/**
 * Use every equipped gear active that is ready (headless bots; the same call
 * as tapping its HUD button). Returns the ids used.
 */
export function defenseSceneE2eUseReadyGearActives(
  scene: DefenseSceneE2eDelegate,
): string[] {
  const player = scene.run.player?.damageable;
  if (scene.run.nightEnded || !player || player.hp <= 0) return [];
  const now = scene.time.now;
  const used: string[] = [];
  for (const active of gearActiveAbilities()) {
    if (gearActiveCooldownRemaining(now, active.id) > 0) continue;
    if (gearUseActiveAbility(now, player, active.id)) used.push(active.id);
  }
  return used;
}

export function defenseSceneE2eIsTouchButtonPressed(
  scene: DefenseSceneE2eDelegate,
  testId: string,
): boolean {
  const map: Record<string, Phaser.GameObjects.Container | undefined> = {
    "combat-atk": scene.attackButton,
    "combat-mode": scene.modeToggle.container,
    "combat-auto": scene.autoToggle.container,
  };
  const direct = map[testId];
  if (direct) return isTouchButtonVisuallyPressed(direct);
  if (testId === "defense-return-to-town" && scene.run.returnToTownBtn) {
    return isTouchButtonVisuallyPressed(scene.run.returnToTownBtn.container);
  }
  if (testId === "defense-leave-endless" && scene.run.leaveEndlessBtn) {
    return isTouchButtonVisuallyPressed(scene.run.leaveEndlessBtn.container);
  }
  return false;
}

export function defenseSceneE2eIsEndlessInfiniteHp(
  scene: DefenseSceneE2eDelegate,
): boolean {
  return scene.run.endlessInfiniteHp;
}

export function defenseSceneE2ePlayerHp(
  scene: DefenseSceneE2eDelegate,
): number {
  return Math.floor(scene.run.player.damageable.hp);
}

/** Playwright: targeting must see respawned endless enemies after dead culls. */
export function defenseSceneE2eCanFocusFirstLivingEnemy(
  scene: DefenseSceneE2eDelegate,
): boolean {
  const e = scene.run.enemies.find((entry) => entry.damageable.alive);
  if (!e) return false;
  const pick = scene.run.targeting.findEnemyNearWorldPoint(
    e.sprite.x,
    e.sprite.y,
  );
  return pick?.id === e.id;
}

export function defenseSceneE2eDamageFirstLivingEnemy(
  scene: DefenseSceneE2eDelegate,
  amount: number,
): void {
  const e = scene.run.enemies.find((entry) => entry.damageable.alive);
  if (!e) return;
  applyDamage(e.damageable, worldHit(amount, "impact", "instant"));
}

/** E2E: trigger blink PVFX clips for depart / arrive capture compares. */
export function defenseSceneE2ePreviewBlinkFx(
  scene: DefenseSceneE2eDelegate,
  kind: "depart" | "arrive",
): void {
  defenseSceneE2eKillAllEnemies(scene);
  scene.run.spawnPlanComplete = true;
  setShowHitboxes(scene.registry, false);
  const px = scene.run.player.sprite.x;
  const py = scene.run.player.sprite.y;
  scene.cameras.main.centerOn(px, py);
  if (kind === "depart") {
    playBlinkDepartFx(scene, px, py, (go) => scene.run.registerWorldDraw(go));
    return;
  }
  const landX = px + 140;
  const landY = py;
  scene.run.player.sprite.setPosition(landX, landY);
  const body = scene.run.player.sprite.body as Phaser.Physics.Arcade.Body;
  body?.reset(landX, landY);
  body?.updateCenter();
  scene.cameras.main.centerOn(landX, landY);
  playBlinkArriveFx(scene, landX, landY, (go) =>
    scene.run.registerWorldDraw(go),
  );
}

let e2eShadowBoltPreviewSprite: Phaser.GameObjects.Sprite | null = null;

function defenseSceneE2eHideCaptureHud(scene: DefenseSceneE2eDelegate): void {
  setShowHitboxes(scene.registry, false);
  setShowTouchInput(scene.registry, false);
  (scene as DefenseScene).e2eSetHudChromeVisible(false);
}

/** E2E: freeze one shadow-bolt flight/impact frame at the player (ingame capture). */
export function defenseSceneE2ePreviewShadowBoltFx(
  scene: DefenseSceneE2eDelegate,
  clip: ShadowBoltPvfxClip,
  frame: number,
): void {
  // Do not kill all enemies here: with spawnPlanComplete that can end the
  // night and paint loot tooltips into frame captures.
  defenseSceneE2eHideCaptureHud(scene);
  const px = scene.run.player.sprite.x;
  const py = scene.run.player.sprite.y;
  scene.cameras.main.centerOn(px, py);

  e2eShadowBoltPreviewSprite?.destroy();
  e2eShadowBoltPreviewSprite = null;

  const textureKey =
    clip === "flight"
      ? PVFX_TEXTURE.shadowBoltFlight
      : PVFX_TEXTURE.shadowBoltImpact;
  registerCombatPvfxAnimations(scene);
  if (!scene.textures.exists(textureKey)) {
    throw new Error(`PVFX texture missing for preview: ${textureKey}`);
  }
  const entry = PVFX_FX_ASSETS.find((a) => a.key === textureKey);
  const scale = 1.85;
  const w = (entry?.frameWidth ?? 112) * scale;
  const h = (entry?.frameHeight ?? 56) * scale;

  const sprite = scene.add
    .sprite(px, py, textureKey, frame)
    .setDepth(DEFENSE_RENDER_DEPTH.projectile + 0.4)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setAlpha(0.92)
    .setDisplaySize(w, h)
    .setRotation(0);
  applyShadowBoltOrigin(sprite, clip, frame);
  scene.run.registerWorldDraw(sprite);
  e2eShadowBoltPreviewSprite = sprite;
}

/** E2E: trigger holy heal VFX at the player for before/after capture compares. */
export function defenseSceneE2ePreviewHolyFx(
  scene: DefenseSceneE2eDelegate,
  kind: "flash" | "channel",
): void {
  defenseSceneE2eKillAllEnemies(scene);
  const px = scene.run.player.sprite.x;
  const py = scene.run.player.sprite.y;
  scene.cameras.main.centerOn(px, py);
  setShowHitboxes(scene.registry, false);
  if (kind === "flash") {
    showFlashHealPulseFx(scene, px, py, (go) =>
      scene.run.registerWorldDraw(go),
    );
    return;
  }
  scene.run.healChannelFx?.destroy();
  scene.run.healChannelFx = new SpellHealChannelFx(scene);
  scene.run.healChannelFx.start(px, py, (go) =>
    scene.run.registerWorldDraw(go),
  );
}

export type EnemyMeleeFxShowcaseResult = {
  facingRad: number;
  spriteRotation: number;
  flipX: boolean;
  offX: number;
  side: "L" | "R";
};

function meleeFacingTowardPlayer(
  ex: number,
  ey: number,
  px: number,
  py: number,
): number {
  return Math.atan2(py - ey, px - ex);
}

/** E2E: spawn at offX, sync combat facing, play one melee swipe toward player. */
export function defenseSceneE2eShowcaseEnemyMeleeSwipe(
  scene: DefenseSceneE2eDelegate,
  enemyDefId: string,
  offX: number,
): EnemyMeleeFxShowcaseResult {
  defenseSceneE2eKillAllEnemies(scene);
  scene.run.spawnPlanComplete = false;
  const px = scene.run.player.sprite.x;
  const py = scene.run.player.sprite.y;
  scene.cameras.main.centerOn(px, py);
  setShowHitboxes(scene.registry, false);
  const ex = px + offX;
  const ey = py;
  scene.spawnEnemyAt(ex, ey, undefined, enemyDefId, 9999);
  const facingRad = meleeFacingTowardPlayer(ex, ey, px, py);
  const enemy = scene.run.enemies.find(
    (entry) => entry.defId === enemyDefId && entry.damageable.alive,
  );
  if (enemy) {
    enemy.combat.facing = facingRad;
    enemy.sprite.setPosition(ex, ey);
  }
  const spec = enemyMeleeFxSpec(enemyDefId);
  const pose = spec
    ? enemyMeleeFxTransform(facingRad, spec)
    : { rotation: facingRad + Math.PI, flipX: false };
  const spriteRotation = pose.rotation;
  const side: "L" | "R" = offX >= 0 ? "R" : "L";
  const label = scene.add.text(ex, ey - 48, side, {
    fontFamily: "monospace",
    fontSize: "28px",
    color: "#ffee00",
    stroke: PALETTE_CSS.black,
    strokeThickness: 4,
  });
  label.setDepth(10_000);
  label.setOrigin(0.5, 0.5);
  scene.time.delayedCall(2200, () => label.destroy());
  const melee = enemy?.combatTuning.melee;
  const activeMs = melee?.activeMs ?? 220;
  if (!melee) {
    throw new Error(
      `E2E melee FX preview requires combat.melee on ${enemyDefId}`,
    );
  }
  showEnemyMeleeSwipe(
    scene,
    enemyDefId,
    ex,
    ey,
    facingRad,
    undefined,
    activeMs,
    {
      vfxDisplayW: melee.vfxDisplayW,
      vfxDisplayH: melee.vfxDisplayH,
      vfxOffsetWu: melee.vfxOffsetWu,
    },
  );
  return { facingRad, spriteRotation, flipX: pose.flipX, offX, side };
}

/** E2E: spawn one enemy and play its melee swipe FX toward the player. */
export function defenseSceneE2ePreviewEnemyMeleeFx(
  scene: DefenseSceneE2eDelegate,
  enemyDefId: string,
  offX = 52,
): EnemyMeleeFxShowcaseResult {
  return defenseSceneE2eShowcaseEnemyMeleeSwipe(scene, enemyDefId, offX);
}
