import type { SaveGame } from "../core/save/saveTypes";
import type { ReportTab } from "../ui/panels/NightReportPanel";
import { isE2EEnabled } from "./e2eMode";

export type DefenseGameE2EState = {
  ready: boolean;
  scene: string;
  assetsLoaded: boolean;
  player: { x: number; y: number } | null;
  flags: Record<string, boolean | number | string>;
  api: DefenseGameE2EApi | null;
};

export type DefenseGameE2EApi = {
  startNight(): void;
  setStick(dx: number, dy: number, ms?: number): Promise<void>;
  clearStick(): void;
  tapMelee(): void;
  tapRanged(): void;
  castSpell(slot: number): Promise<void>;
  getSave(): SaveGame | null;
  setSave(partial: Partial<SaveGame>): void;
  /** Override live movement tuning via `applyPlayerTuning` / `playerTuning()`. */
  setPlayerMoveSpeedWu(moveSpeedWu: number): void;
  /** Override melee knockback (world units); null restores gear-effective tuning. */
  setMeleeKnockbackWu(wu: number | null): void;
  /** Melee knockback after gear/talents (`playerTuning`). */
  getMeleeKnockbackWu(): number;
  spawnTestEnemy(x?: number, y?: number): void;
  spawnTestEnemyByDef(defId: string, offX?: number, offY?: number): void;
  setGodMode(on: boolean): void;
  /** Per-save debug cheat: spells ignore cooldown (persists via commitLiveDebugSettings). */
  setZeroSpellCooldown(on: boolean): void;
  isZeroSpellCooldown(): boolean;
  damagePlayer(amount: number): void;
  /** Melee swing on the player (attacker id set — shell / thorns path). */
  meleeHitPlayer(amount: number, attackerId?: string): void;
  getFrostArmorState(): {
    endsAt: number;
    chargesLeft: number;
    absorbPerCharge: number;
    shellFxActive: boolean;
  } | null;
  killAllEnemies(): void;
  forceWinNight(): void;
  textureLoaded(key: string): boolean;
  auditSpellBarTextures(): Array<{
    slot: number;
    spellId: string;
    key: string;
    loaded: boolean;
    width: number;
    height: number;
  }>;
  sampleFps(seconds?: number): Promise<number>;
  /**
   * Fixed-timestep mode for the fight harness: stop the animation-frame
   * loop, seed Math.random, then advance the game with `stepGame` (headless,
   * `stepMs` of game time per frame; `renderEvery` > 0 also renders every
   * that many frames). `stopFixedStep` restores both.
   */
  startFixedStep(stepMs: number, seed: number, renderEvery?: number): void;
  /** Advance `frames` fixed steps; returns game time (ms). No-op unless started. */
  stepGame(frames: number): number;
  stopFixedStep(): void;
  getAttackPhase(): string;
  /** Melee swings started since the run began (monotone; a slow frame cannot hide one). */
  getMeleeSwingCount(): number;
  getProjectileCount(): number;
  getPlayerSpellProjectiles(): Array<{
    spellId: string | null;
    trackEnemyId: string | null;
    talentHitSourceId: string | null;
    x: number;
    y: number;
    vx: number;
    vy: number;
  }>;
  getLivingEnemies(): Array<{ id: string; x: number; y: number }>;
  /** World-space delta for a living enemy (E2E moving-target probes). */
  offsetEnemyById(enemyId: string, dx: number, dy: number): boolean;
  setFocusEnemyId(enemyId: string | null): void;
  /** Deathless Shadowform + talent bolt procs for the rest of the defense run. */
  primeDeathlessShadowform(): void;
  /** Frost Brittle talent ability for the rest of the defense run (E2E). */
  primeBrittleTalent(): void;
  /** Focus-target affliction strip tile ids (`enemy_afflict_*`). */
  getFocusAfflictionIds(): string[];
  /** Sprite `tintTopLeft` for a living enemy; null when missing. */
  getEnemyTintTopLeft(enemyId: string): number | null;
  /** "melee" | "ranged" | "auto" in Defense; null outside Defense. */
  getAttackMode(): string | null;
  /** HP of each living enemy in the active Defense or Adventure scene. */
  getLivingEnemyHps(): number[];
  /** HP of each living contract ally in the active Adventure scene. */
  getAdventureAllyHps(): number[];
  /** Display names of each living contract ally in the active Adventure scene. */
  getAdventureAllyNames(): string[];
  /** Living contract allies in Defense or Adventure, with world positions. */
  getContractAllyPositions(): Array<{
    allyId: string;
    role: string;
    x: number;
    y: number;
  }>;
  /** Current contract-ally squad order in Defense or Adventure. */
  getAllySquadOrder(): string | null;
  /** Set melee / ranged / auto without attacking (validation bot). */
  setAttackMode(mode: import("../config").AttackMode): void;
  /** Living enemies' world positions and HP (Defense or Adventure). */
  getLivingEnemyPositions(): Array<{ x: number; y: number; hp: number }>;
  /** Damage dealt to enemies by damage type since the last reset (real-fight harness). */
  getCombatTally(): import("./combatTally").CombatTally;
  /** Per-enemy real-fight telemetry (`npm run sim:fights`). */
  getEnemyTally(): import("./enemyTally").EnemyTally;
  resetEnemyTally(): void;
  /** Spell casts started and HP healed since the last reset (real-fight harness). */
  getCastTally(): import("./combatTally").CastTally;
  /** Active windup / channel spell and ready auto-cast windup spells (win-model bot). */
  getSpellCastState(): {
    activeSpellId: string | null;
    phase: "windup" | "channeling" | null;
    readyWindupSpellIds: string[];
  };
  resetCombatTally(): void;
  getEnemyCount(): number;
  setManualReturnToTown(on: boolean): void;
  nightEnded(): boolean;
  hasReturnButton(): boolean;
  nightReportBoard(): ReportTab | null;
  returnToTown(): void;
  getUiTapTargets(): Record<string, { x: number; y: number }>;
  getSpellSlotHitRects(): Array<{
    index: number;
    x: number;
    y: number;
    width: number;
    height: number;
  }>;
  isUiButtonPressed(testId: string): boolean;
  getAutoAttackEnabled(): boolean;
  /** Turn the HUD auto attack on or off (Defense only). */
  setAutoAttackEnabled(on: boolean): void;
  /** Use every ready gear active (e.g. Rally); returns the ids used. */
  useReadyGearActives(): string[];
  getDefenseWallHp(): number;
  /**
   * Floor the wall HP so a night cannot breach it; the floor survives the
   * night start (kept in the registry) until {@link clearDefenseWallHpOverride}.
   */
  setDefenseWallHp(hp: number): void;
  /** Drop the wall HP floor so enemy wall damage counts again. */
  clearDefenseWallHpOverride(): void;
  setSpawnPlanComplete(complete?: boolean): void;
  e2eBottomChromeTextureKey(): string | null;
  /** Teleport the hero in Defense or Adventure (e2e outing helpers). */
  setPlayerPosition(x: number, y: number): void;
  /** Hero world position in Defense or Adventure. */
  getPlayerPosition(): { x: number; y: number };
  /** Living sprites in the Defense scene whose texture key matches (FX probes). */
  countSpritesByTexture(textureKey: string): number;
  getObstacleBlockerAabb(index: number): {
    left: number;
    top: number;
    right: number;
    bottom: number;
    cx: number;
    cy: number;
    w: number;
    h: number;
  };
  getObstacleArcadeBodyAabb(index: number): {
    left: number;
    top: number;
    right: number;
    bottom: number;
    cx: number;
    cy: number;
    w: number;
    h: number;
  };
  getPlayerBodyRadius(): number;
  getMaxPlayerObstacleOverlapPx(obstacleIndex?: number): number;
  centerDefenseCameraOn(worldX: number, worldY: number): void;
  getObstacleBumpProbe(
    obstacleIndex: number,
    approach: "north" | "south" | "east" | "west",
  ): {
    player: { x: number; y: number };
    surfaceGapPx: number;
    penetrationPx: number;
    edgeErrPx: number;
    pastCenter: boolean;
  };
  getFlushTangentPosition(
    obstacleIndex: number,
    approach: "north" | "south" | "east" | "west",
    beyondPx: number,
  ): { x: number; y: number };
  resolvePlayerObstacleOverlap(): void;
  getDefenseCameraScroll(): { x: number; y: number };
  /** Field half-extents in world px (after Boot applied `defense-maps.json`). */
  getDefenseHalfHeight(): number;
  getDefenseHalfWidth(): number;
  getDefenseHudLayoutProbe(): ReturnType<
    import("../scenes/defense/DefenseSceneE2EHost").DefenseSceneE2eHost["hudLayoutProbe"]
  >;
  worldPointToDefenseScreen(
    worldX: number,
    worldY: number,
  ): { x: number; y: number };
  sampleDefenseHudBandPixelsAsync(): Promise<
    Awaited<
      ReturnType<
        import("../scenes/defense/DefenseSceneE2EHost").DefenseSceneE2eHost["sampleHudBandPixelsAsync"]
      >
    >
  >;
  setShowEnemyPaths(on: boolean): void;
  setShowHitboxes(on: boolean): void;
  /** E2E-only hero animation readout (clip, frame, contact, foot line, body box). */
  setHeroAnimationOverlay(on: boolean): void;
  /** E2E A/B for fire nova plume Y scale; omit arg to clear override. */
  setFlameRingVerticalStretch(stretch: number | null): void;
  setShowTouchInput(on: boolean): void;
  getTownBuildingDebugRectCount(): number;
  getTownTouchDebugRectCount(): number;
  /** Fortify screen state, or null when it is not open. */
  fortifyState(): ReturnType<
    import("../scenes/FortifyScene").FortifyScene["e2eState"]
  > | null;
  /** Sandbox state (open layout, real layouts, untouched base), or null when Fortify is closed. */
  fortifySandbox(): ReturnType<
    import("../scenes/FortifyScene").FortifyScene["e2eSandbox"]
  > | null;
  fortifyTapTile(tileX: number, tileY: number): void;
  fortifyArm(typeId: string | null): void;
  /** Hover the mouse over a field tile while placing (moves the ghost). */
  fortifyHoverTile(tileX: number, tileY: number): void;
  /** Structures of the running night (hp, alive, position). */
  damageDefenseStructure(uid: string, amount: number): boolean;
  defenseStructureStates(): ReturnType<
    import("../scenes/defense/DefenseSceneE2EHost").DefenseSceneE2eHost["structureStates"]
  >;
  openSpellSortPanel(): void;
  isSpellSortPanelOpen(): boolean;
  getSpellSortSlotHitRects(): Array<{
    index: number;
    x: number;
    y: number;
    width: number;
    height: number;
  }>;
  getSpellSortBarSlots(): string[];
  openEndlessPanel(): void;
  isEndlessPanelOpen(): boolean;
  startEndless(enemyId: string, infiniteHp?: boolean): void;
  getEndlessPanelDefaultConcurrent(): number;
  setEndlessInfiniteHp(enabled: boolean): void;
  getEndlessInfiniteHp(): boolean;
  isEndlessInfiniteHp(): boolean;
  getPlayerHp(): number;
  scrollEndlessEnemyList(deltaY: number): void;
  getEndlessEnemyListScrollState(): {
    scrollY: number;
    maxScroll: number;
    listTop: number;
    listViewportH: number;
    contentHeight: number;
    scrollbarVisible: boolean;
    maxVisibleRows: number;
  } | null;
  getEndlessSelectedEnemyId(): string | null;
  getEndlessSelectedEnemyIds(): string[];
  getEndlessRosterEnemyIds(): string[];
  getEndlessEnemyConcurrentCap(enemyId: string): number | null;
  toggleEndlessEnemy(enemyId: string): void;
  setEndlessEnemyCap(enemyId: string, cap: number): void;
  isEndlessDefense(): boolean;
  isWavePlannerDefense(): boolean;
  /** `defId` of every living enemy in the active Defense scene. */
  getLivingEnemyDefIds(): string[];
  /** Lightning Shield: buff time left and the melee charges it can still answer. */
  getLightningShieldState(): {
    active: boolean;
    remainingMs: number;
    charges: number;
  };
  /** Stun time left for each living enemy, in spawn order (0 = not stunned). */
  getLivingEnemyStunMs(): number[];
  getEndlessEnemyId(): string | null;
  getEndlessEnemyIds(): string[];
  hasLeaveEndlessButton(): boolean;
  canFocusFirstLivingEnemy(): boolean;
  damageFirstLivingEnemy(amount: number): void;
  previewHolyFx(kind: "flash" | "channel"): void;
  previewBlinkFx(kind: "depart" | "arrive"): void;
  previewShadowBoltFx(clip: "flight" | "impact", frame: number): void;
  previewEnemyMeleeFx(enemyDefId: string, offX?: number): void;
  showcaseEnemyMeleeSwipe(defId: string, offX: number): void;
  clearPlayerMeleeFxFlag(): void;
  clearEnemyMeleeFxFlag(): void;
};

declare global {
  interface Window {
    __DEFENSEGAME_E2E__?: DefenseGameE2EState;
    /** Defense HUD layout snapshot written by DefenseHudController (e2e/debug only). */
    __HUD_DEBUG__?: Record<string, unknown>;
  }
}

export function defaultE2EState(): DefenseGameE2EState {
  return {
    ready: false,
    scene: "boot",
    assetsLoaded: false,
    player: null,
    flags: {},
    api: null,
  };
}

export function getE2EState(): DefenseGameE2EState {
  if (typeof window === "undefined") {
    return defaultE2EState();
  }
  if (!window.__DEFENSEGAME_E2E__) {
    window.__DEFENSEGAME_E2E__ = defaultE2EState();
  }
  return window.__DEFENSEGAME_E2E__;
}

export function publishE2E(
  patch: Partial<Omit<DefenseGameE2EState, "api">> & {
    api?: Partial<DefenseGameE2EApi> | null;
  },
): void {
  const cur = getE2EState();
  const next: DefenseGameE2EState = {
    ...cur,
    ...patch,
    flags: patch.flags ? { ...cur.flags, ...patch.flags } : cur.flags,
    api:
      patch.api === undefined
        ? cur.api
        : patch.api === null
          ? null
          : { ...(cur.api ?? ({} as DefenseGameE2EApi)), ...patch.api },
  };
  window.__DEFENSEGAME_E2E__ = next;
}

/**
 * Call at module load so Playwright always sees the hook object before the
 * (lazy) E2E installer chunk loads and async boot finishes.
 */
export function seedE2EWindowStub(): void {
  if (!isE2EEnabled() || typeof window === "undefined") return;
  window.__DEFENSEGAME_E2E__ = defaultE2EState();
}
