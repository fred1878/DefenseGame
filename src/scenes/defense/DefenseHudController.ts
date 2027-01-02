import type Phaser from "phaser";
import { playUiSfx } from "../../audio/uiSfx";
import { DEFENSE_UI_DEPTH } from "../../config/renderDepth";
import { PALETTE_CSS } from "../../ui/theme/uiPalette";
import type { AttackMode } from "../../config";
import type { SaveGame } from "../../core/save/saveTypes";
import { scaleUiX, scaleUiY } from "../../config/uiScale";
import { uiPartKey } from "../../content/uiParts";
import { UI_TEXTURE } from "../../content/assets";
import { isE2EEnabled } from "../../e2e/e2eMode";
import { VirtualStick } from "../../input/VirtualStick";
import type { Player } from "../../entities/Player";
import { SpellCastController } from "../../combat/rules/SpellCastController";
import { debugZeroSpellCooldown } from "../../debug/debugCombat";
import { showMinimap } from "../../debug/DebugState";
import { CastBar } from "../../ui/hud/CastBar";
import { SpellBar } from "../../ui/hud/SpellBar";
import { ActiveAbilityButton } from "../../ui/hud/ActiveAbilityButton";
import { gearActiveAbilities } from "../../gear/gearRuntime";
import {
  createCombatHudChrome,
  type CombatHudChrome,
} from "../../ui/hud/combatHudChrome";
import {
  DefenseMinimap,
  defenseMinimapLayout,
  defenseMinimapScreenRect,
} from "../../ui/hud/defenseMinimap";
import { defensePlayAreaLayout } from "../../ui/layout/screenLayout";
import { createAimEdgeTint } from "../../ui/hud/aimEdgeTint";
import {
  buildCombatStickUiMask,
  bottomHudStripLayout,
  combatChromeLayout,
  combatDebugButtonPosition,
  HUD_SIDE,
  readSafeInsets,
  type SafeInsets,
} from "../../ui/layout/screenLayout";
import {
  DEFENSE_TOP_CHROME_TRIM_PX,
  hudTextPosition,
} from "../../ui/hud/defenseHudLayout";
import {
  createTouchButton,
  createTouchCircleButton,
} from "../../ui/touch/touchButton";
import type { TouchButtonHandle } from "../../ui/touch/touchButton";
import { uiTextStyle } from "../../ui/layout/uiTextStyle";
import {
  attackModeValue,
  AUTO_PLATE_TOGGLE_STYLE,
  createCombatPlateToggle,
  PLATE_TOGGLE_COLORS,
  type PlateToggle,
} from "../../ui/hud/combatPlateToggle";
import {
  createDefenseTopHud,
  defenseTopHudLayout,
  type DefenseTopHud,
} from "../../ui/hud/defenseTopHud";
import {
  createTalentBuffBar,
  type TalentBuffBar,
} from "../../ui/hud/talentBuffBar";
import { prewarmCombatBuffIcons } from "../../ui/hud/combatBuffBar";
import { frameTouchButton, hasUiPart } from "../../ui/layout/uiFrame";
import { hudBandHeight } from "../../ui/layout/screenLayoutCore";
import { runDefenseUiFactory } from "../../world/defenseWorldAddHook";
import {
  createDefenseHudActionButtons,
  DEFENSE_CONSUMABLE_BUTTON,
  defenseActionRowPosition,
  defenseReviveButtonX,
  publishHudDebug,
} from "./DefenseHudButtons";
import { AllyReviveButton } from "../../ui/hud/AllyReviveButton";
import { AllySquadOrderButton } from "../../ui/hud/AllySquadOrderButton";
import {
  normalizeAllySquadOrder,
  type AllySquadOrder,
} from "../../core/save/allySquadOrder";
import {
  adventureHudLayout,
  ADVENTURE_HUD_METRICS,
} from "../../ui/hud/adventureHudLayout";
import { adventureActiveAbilityTestId } from "../adventure/adventureCombatHudIds";
import { ADVENTURE_MAP_RECT } from "../adventure/adventureLayout";

export type DefenseHudControllerDeps = {
  scene: Phaser.Scene;
  save: SaveGame;
  player: Player;
  endless: boolean;
  /** Custom wave planner — same leave-to-town affordance as endless. */
  wavePlanner: boolean;
  /** Daytime town raid: leave-to-town like the debug modes. */
  reverseSiege?: boolean;
  registerUiDraw: (go: Phaser.GameObjects.GameObject) => void;
  onManualAttack: () => void;
  onSpellCastRequest: (spellId: string) => void;
  onSpellAutoCastToggle: (slotIndex: number) => void;
  onGroundCastArm: (spellId: string, pointer: Phaser.Input.Pointer) => void;
  onGroundCastCancel: () => void;
  onOpenDebugMenu: () => void;
  onOpenSettings: () => void;
  onLeaveEndless: () => void;
  onUsePotion: () => void;
  onUseBomb: () => void;
  /** Gear-granted active ability tapped (one button per ability). */
  onUseActive: (abilityId: string) => void;
  /** Gravecall's revive charge tapped. */
  onRevive?: (() => void) | undefined;
  getAutoAttackEnabled: () => boolean;
  setAutoAttackEnabled: (on: boolean) => void;
  onCycleSquadOrder?: (() => void) | undefined;
  getSquadOrder?: (() => AllySquadOrder) | undefined;
};

export type DefenseHudBuild = {
  safe: SafeInsets;
  hudChrome: CombatHudChrome;
  attackButton: Phaser.GameObjects.Container;
  modeToggle: PlateToggle;
  autoToggle: PlateToggle;
  spellCaster: SpellCastController;
  castBar: CastBar;
  spellBar: SpellBar;
  hudText: Phaser.GameObjects.Text;
  topHud: DefenseTopHud;
  /** Live talent buffs (stacks and seconds) packed into the top bar. */
  talentBuffBar: TalentBuffBar;

  debugBtn: TouchButtonHandle;
  settingsBtn: TouchButtonHandle;
  potionBtn: TouchButtonHandle;
  bombBtn: TouchButtonHandle;
  /** Present only while the equipped gear grants an active ability. */
  activeAbilityBtns: ActiveAbilityButton[];
  /** Present only while Gravecall is learned. */
  reviveBtn: AllyReviveButton | null;
  /** Present when the night can command contract allies. */
  squadOrderBtn: AllySquadOrderButton | null;
  leaveEndlessBtn: TouchButtonHandle | null;
  minimap: DefenseMinimap;
  minimapLayout: ReturnType<typeof defenseMinimapLayout>;
  stick: VirtualStick;
  uiBlockers: Phaser.GameObjects.GameObject[];
  refreshModeToggle: (mode: AttackMode) => void;
  refreshAutoToggle: () => void;
  setHudChromeVisible: (visible: boolean) => void;
  /** Ground-aim feedback: gold aimed slot + red play-area edge (`null` clears). */
  setGroundAim: (spellId: string | null) => void;
};

/** Adventure combat HUD inputs: stage-owned spell bar plus the shared buttons. */
export type AdventureHudControllerDeps = {
  scene: Phaser.Scene;
  registerUiDraw: (go: Phaser.GameObjects.GameObject) => void;
  /** Spell bar owned by `AdventureCombatStage`. */
  spellBar: SpellBar;
  /** Cycle the player's attack mode (Melee → Ranged → Auto) like Defense. */
  onCycleAttackMode: () => AttackMode;
  /** Current player attack mode, used to seed the mode toggle label. */
  getAttackMode: () => AttackMode;
  onManualAttack: () => void;
  onFlee: () => void;
  onPause: () => void;
  onUsePotion: () => void;
  onUseBomb: () => void;
  /** Gear-granted active ability tapped (one button per ability). */
  onUseActive: (abilityId: string) => void;
  getAutoAttackEnabled: () => boolean;
  setAutoAttackEnabled: (on: boolean) => void;
  onCycleSquadOrder?: (() => void) | undefined;
  getSquadOrder?: (() => AllySquadOrder) | undefined;
};

export type AdventureHudBuild = {
  attackButton: Phaser.GameObjects.Container;
  /** Defense-style attack-mode toggle (Melee/Ranged/Auto). */
  modeToggle: PlateToggle;
  fleeBtn: TouchButtonHandle;
  pauseBtn: TouchButtonHandle;
  /** Auto-attack toggle (ON/OFF). */
  autoToggle: TouchButtonHandle;
  /** Live talent, gear and status buffs over the play area. */
  talentBuffBar: TalentBuffBar;
  potionBtn: TouchButtonHandle;
  bombBtn: TouchButtonHandle;
  /** Present only while the equipped gear grants an active ability. */
  activeAbilityBtns: ActiveAbilityButton[];
  squadOrderBtn: AllySquadOrderButton | null;
  uiBlockers: Phaser.GameObjects.GameObject[];
  /** Refresh the auto-attack toggle label after a programmatic change. */
  refreshAutoToggle: () => void;
  /** Hide or show every Adventure combat HUD control (pause / modal). */
  setHudChromeVisible: (visible: boolean) => void;
};

/** Combat HUD chrome, toggles, spell bar, stick mask; action buttons in `DefenseHudButtons`. */
export function createDefenseHudController(
  deps: DefenseHudControllerDeps,
): DefenseHudBuild {
  return runDefenseUiFactory(deps.scene, () => buildDefenseHudController(deps));
}

/** Adventure combat HUD: same chrome, buttons and stage spell bar as Defense. */
export function createAdventureHudController(
  deps: AdventureHudControllerDeps,
): AdventureHudBuild {
  return runDefenseUiFactory(deps.scene, () =>
    buildAdventureHudController(deps),
  );
}

function scaleAdventureControl(
  go: Phaser.GameObjects.GameObject,
  scale: number,
): void {
  (
    go as Phaser.GameObjects.GameObject & {
      setScale: (x: number, y?: number) => unknown;
    }
  ).setScale(scale);
}

function buildAdventureHudController(
  deps: AdventureHudControllerDeps,
): AdventureHudBuild {
  const { scene } = deps;
  const registerUi = deps.registerUiDraw;
  const safe = readSafeInsets();
  const activeAbilities = gearActiveAbilities();
  const layout = adventureHudLayout(scene, safe, activeAbilities.length);
  const hudChrome = createCombatHudChrome(
    scene,
    safe,
    40,
    layout.panel.y - layout.panel.height / 2,
  );
  for (const root of hudChrome.roots) registerUi(root);

  const uiBlockers: Phaser.GameObjects.GameObject[] = [];
  const addBlocker = (go: Phaser.GameObjects.GameObject) => {
    uiBlockers.push(go);
  };

  for (const slot of deps.spellBar.getUiContainers()) addBlocker(slot);

  const scale = layout.scale;
  const metrics = ADVENTURE_HUD_METRICS;
  let refreshModeToggle!: (mode: AttackMode) => void;
  let refreshAutoToggle!: () => void;

  const attackButton = createTouchCircleButton(
    scene,
    layout.attack.x,
    layout.attack.y,
    "Attack",
    metrics.attackRadius,
    deps.onManualAttack,
    DEFENSE_UI_DEPTH.hudOverlayButton,
    UI_TEXTURE.atkCircle,
  );
  attackButton.setData("testid", "adventure-attack");
  scaleAdventureControl(attackButton, scale);
  registerUi(attackButton);
  addBlocker(attackButton);

  const autoToggle = createCombatPlateToggle(
    scene,
    layout.auto.x,
    layout.auto.y,
    metrics.autoWidth,
    metrics.autoHeight,
    () => {
      playUiSfx(scene, "click");
      deps.setAutoAttackEnabled(!deps.getAutoAttackEnabled());
      refreshAutoToggle();
    },
    {
      ...AUTO_PLATE_TOGGLE_STYLE,
      caption: "Auto",
      offValueColor: PLATE_TOGGLE_COLORS.value,
      singleLabel: true,
      tapPadding: scaleUiX(2),
      depth: DEFENSE_UI_DEPTH.hudOverlayButton,
    },
  );
  autoToggle.container.setData("testid", "adventure-auto-attack");
  scaleAdventureControl(autoToggle.container, scale);
  registerUi(autoToggle.container);
  addBlocker(autoToggle.container);

  refreshAutoToggle = () => {
    const on = deps.getAutoAttackEnabled();
    autoToggle.setOn(on);
  };
  refreshAutoToggle();

  const flee = createTouchButton(
    scene,
    layout.flee.x,
    layout.flee.y,
    "Flee",
    () => {
      playUiSfx(scene, "click");
      deps.onFlee();
    },
    {
      width: metrics.fleeWidth,
      height: metrics.fleeHeight,
      depth: DEFENSE_UI_DEPTH.hudOverlayButton,
      fontSize: "24px",
      fillColor: 0x3f3f46,
      strokeColor: 0xa1a1aa,
      tapPadding: scaleUiX(2),
      frameTextureKey: UI_TEXTURE.fleePlaque,
    },
  );
  for (const child of flee.container.list) {
    if (child.type === "Text") {
      (child as Phaser.GameObjects.Text).setX(metrics.fleeWidth * 0.15);
    }
  }
  flee.container.setData("testid", "adventure-flee");
  scaleAdventureControl(flee.container, scale);
  registerUi(flee.container);
  addBlocker(flee.container);

  const pause = createTouchButton(
    scene,
    layout.pause.x,
    layout.pause.y,
    "Pause",
    deps.onPause,
    {
      width: metrics.pauseWidth,
      height: metrics.toggleHeight,
      depth: DEFENSE_UI_DEPTH.hudOverlayButton,
      fontSize: "13px",
      fillColor: 0x3f3f46,
      strokeColor: 0xa1a1aa,
      tapPadding: scaleUiX(2),
    },
  );
  pause.container.setData("testid", "adventure-pause");
  scaleAdventureControl(pause.container, scale);
  registerUi(pause.container);
  addBlocker(pause.container);

  const modeToggle = createCombatPlateToggle(
    scene,
    pause.container.x +
      metrics.pauseWidth / 2 +
      scaleUiX(8) * scale +
      metrics.toggleWidth / 2,
    pause.container.y,
    metrics.toggleWidth,
    metrics.toggleHeight,
    () => {
      playUiSfx(scene, "click");
      refreshModeToggle(deps.onCycleAttackMode());
    },
    {
      caption: "MODE",
      onFrame: "btnDark",
      offFrame: "btnDark",
      onValueColor: PLATE_TOGGLE_COLORS.gold,
      offValueColor: PLATE_TOGGLE_COLORS.gold,
      glowWhenOn: false,
      depth: DEFENSE_UI_DEPTH.hudOverlayButton,
    },
  );
  modeToggle.container.setData("testid", "adventure-mode");
  scaleAdventureControl(modeToggle.container, scale);
  registerUi(modeToggle.container);
  addBlocker(modeToggle.container);

  refreshModeToggle = (mode: AttackMode) => {
    modeToggle.setLabel(attackModeValue(mode));
    modeToggle.setOn(mode === "ranged" || mode === "auto");
  };
  refreshModeToggle(deps.getAttackMode());

  const activeAbilityBtns = activeAbilities.map((ability, index) => {
    const box = layout.actives[index]!;
    const btn = new ActiveAbilityButton(
      scene,
      box.x,
      box.y,
      ability.name,
      () => deps.onUseActive(ability.id),
      adventureActiveAbilityTestId(activeAbilities.length, ability.id),
    );
    btn.abilityId = ability.id;
    btn.setVisible(true);
    scaleAdventureControl(btn.container, scale);
    registerUi(btn.container);
    addBlocker(btn.container);
    return btn;
  });

  const { potionBtn, bombBtn } = createDefenseHudActionButtons(
    {
      scene,
      safe,
      rowY: layout.potion.y,
      showLeave: false,
      onUsePotion: deps.onUsePotion,
      onUseBomb: deps.onUseBomb,
    },
    (go) => {
      registerUi(go);
      addBlocker(go);
    },
  );
  potionBtn.container.setData("testid", "adventure-potion");
  bombBtn.container.setData("testid", "adventure-bomb");
  potionBtn.container.setPosition(layout.potion.x, layout.potion.y);
  bombBtn.container.setPosition(layout.bomb.x, layout.bomb.y);
  scaleAdventureControl(potionBtn.container, scale);
  scaleAdventureControl(bombBtn.container, scale);

  deps.spellBar.applyViewportLayout(layout.spell.centers, layout.spell.scale);

  const talentBuffBar = createTalentBuffBar(
    scene,
    () => ({
      left: ADVENTURE_MAP_RECT.x + 12,
      top: ADVENTURE_MAP_RECT.y + 12,
    }),
    DEFENSE_UI_DEPTH.hud,
    registerUi,
  );
  prewarmCombatBuffIcons(scene);

  const squadOrderBtn = deps.onCycleSquadOrder
    ? new AllySquadOrderButton(
        scene,
        ADVENTURE_MAP_RECT.x + 12 + scaleUiX(38),
        ADVENTURE_MAP_RECT.y + 56,
        "adventure-squad-order",
        () => {
          playUiSfx(scene, "click");
          deps.onCycleSquadOrder!();
        },
      )
    : null;
  if (squadOrderBtn) {
    squadOrderBtn.refresh({
      visible: false,
      order: normalizeAllySquadOrder(deps.getSquadOrder?.()),
    });
    scaleAdventureControl(squadOrderBtn.btn.container, scale);
    registerUi(squadOrderBtn.btn.container);
    addBlocker(squadOrderBtn.btn.container);
  }

  const setHudChromeVisible = (visible: boolean): void => {
    hudChrome.setVisible(visible);
    talentBuffBar.setVisible(visible);
    attackButton.setVisible(visible);
    modeToggle.container.setVisible(visible);
    flee.container.setVisible(visible);
    pause.container.setVisible(visible);
    autoToggle.container.setVisible(visible);
    potionBtn.container.setVisible(visible);
    bombBtn.container.setVisible(visible);
    squadOrderBtn?.setChromeVisible(visible);
    for (const btn of activeAbilityBtns) btn.setVisible(visible);
    for (const c of deps.spellBar.getUiContainers()) c.setVisible(visible);
    for (const go of deps.spellBar.getAimHighlightObjects()) {
      (
        go as Phaser.GameObjects.GameObject &
          Phaser.GameObjects.Components.Visible
      ).setVisible(visible);
    }
    if (!visible) deps.spellBar.setAimedSpell(null);
  };

  return {
    attackButton,
    modeToggle,
    fleeBtn: flee,
    pauseBtn: pause,
    autoToggle,
    talentBuffBar,
    potionBtn,
    bombBtn,
    activeAbilityBtns,
    squadOrderBtn,
    uiBlockers,
    refreshAutoToggle,
    setHudChromeVisible,
  };
}

/** Mirrors DEFENSE_TOP_CHROME_TRIM_PX: the visible top band is the HUD band minus this. */
const DEFENSE_TOP_TRIM = DEFENSE_TOP_CHROME_TRIM_PX;

function buildDefenseHudController(
  deps: DefenseHudControllerDeps,
): DefenseHudBuild {
  const { scene } = deps;
  const registerUi = deps.registerUiDraw;
  const safe = readSafeInsets();
  const chrome = combatChromeLayout(scene, safe);
  const hudChrome = createCombatHudChrome(scene, safe);
  for (const root of hudChrome.roots) {
    registerUi(root);
  }

  const bottomStrip = bottomHudStripLayout(scene, safe);
  const playArea = defensePlayAreaLayout(scene, safe);
  publishHudDebug(
    {
      bottomChromeTextureKey: null,
      stripCenterY: bottomStrip.stripCenterY,
      stripH: bottomStrip.stripH,
      playAreaY: playArea.y,
      playAreaBottom: playArea.y + playArea.height,
      playAreaHeight: playArea.height,
    },
    true,
  );

  const attackButton = createTouchCircleButton(
    scene,
    chrome.atkX,
    chrome.btnY,
    "ATK",
    chrome.atkRadius,
    deps.onManualAttack,
    210,
    UI_TEXTURE.atkCircle,
  );
  registerUi(attackButton);

  let refreshModeToggle!: (mode: AttackMode) => void;
  let refreshAutoToggle!: () => void;

  const modeToggle = createCombatPlateToggle(
    scene,
    chrome.modeX,
    chrome.modeY,
    chrome.toggleW,
    chrome.toggleH,
    () => {
      playUiSfx(scene, "click");
      const mode = deps.player.cycleAttackMode();
      refreshModeToggle(mode);
    },
    {
      caption: "MODE",
      onFrame: "btnDark",
      offFrame: "btnDark",
      onValueColor: PLATE_TOGGLE_COLORS.gold,
      offValueColor: PLATE_TOGGLE_COLORS.gold,
      glowWhenOn: false,
      depth: 210,
    },
  );
  registerUi(modeToggle.container);

  const autoToggle = createCombatPlateToggle(
    scene,
    chrome.autoX,
    chrome.autoY,
    chrome.toggleW,
    chrome.toggleH,
    () => {
      playUiSfx(scene, "click");
      deps.setAutoAttackEnabled(!deps.getAutoAttackEnabled());
      refreshAutoToggle();
    },
    {
      ...AUTO_PLATE_TOGGLE_STYLE,
      depth: 210,
    },
  );
  registerUi(autoToggle.container);

  const spellCaster = new SpellCastController({
    zeroSpellCooldown: () => debugZeroSpellCooldown(scene.registry),
  });
  const castBar = new CastBar(scene);
  const spellBar = new SpellBar(
    scene,
    deps.save.spellBar.slots,
    deps.save.spellBar.autoCastSpellIds,
    spellCaster,
    {
      onCastRequest: (id) => deps.onSpellCastRequest(id),
      onAutoCastToggle: (slot) => deps.onSpellAutoCastToggle(slot),
      onGroundCastArm: (id, pointer) => deps.onGroundCastArm(id, pointer),
      onGroundCastCancel: deps.onGroundCastCancel,
    },
  );
  spellBar.refreshAutoCastBorders(
    deps.save.spellBar.slots,
    deps.save.spellBar.autoCastSpellIds,
  );
  for (const go of spellBar.getUiObjects()) {
    registerUi(go);
  }

  if (isE2EEnabled()) {
    publishHudDebug({
      spellSlot0CanvasY: spellBar.e2eSlotTapCenters()[0]?.y ?? null,
    });
  }

  const uiBlockers: Phaser.GameObjects.GameObject[] = [
    attackButton,
    modeToggle.container,
    autoToggle.container,
    ...spellBar.getUiContainers(),
  ];

  const hudPos = hudTextPosition(safe);
  const hudText = scene.add
    .text(
      hudPos.x,
      hudPos.y,
      "",
      uiTextStyle(scene, {
        fontSize: `${scaleUiX(16)}px`,
        color: PALETTE_CSS.zinc50,
      }),
    )
    .setScrollFactor(0)
    .setDepth(DEFENSE_UI_DEPTH.hud)
    .setWordWrapWidth(scene.scale.width - hudPos.x - HUD_SIDE - safe.right);
  registerUi(hudText);

  const topHud = createDefenseTopHud(
    scene,
    defenseTopHudLayout(
      scene.scale.width,
      safe.top,
      hudBandHeight(safe.top) - DEFENSE_TOP_TRIM,
    ),
    undefined,
    { showWall: deps.reverseSiege !== true },
  );
  for (const r of topHud.roots) registerUi(r);

  const tl = topHud.layout;
  // The buffs are drawn over the play area itself, tucked into its top-left
  // corner under the HUD band, rather than competing for room in the top bar.
  const talentBuffBar = createTalentBuffBar(
    scene,
    () => ({ left: playArea.x + 12, top: playArea.y + 12 }),
    DEFENSE_UI_DEPTH.hud,
    registerUi,
  );
  prewarmCombatBuffIcons(scene);
  const debugBtn = createTouchButton(
    scene,
    tl.debugX + tl.debugW / 2,
    tl.debugY + tl.debugH / 2,
    "",
    () => {
      playUiSfx(scene, "click");
      deps.onOpenDebugMenu();
    },
    {
      width: tl.debugW,
      height: tl.debugH,
      depth: DEFENSE_UI_DEPTH.hud,
      fontSize: "16px",
      fillColor: 0x1c1714,
      strokeColor: 0x1c1714,
      tapPadding: 6,
    },
  );
  frameTouchButton(scene, debugBtn.container, "btn", tl.debugW, tl.debugH);
  // Gear icon over a small "DEBUG" label (mockup `defense-hud.html`).
  if (hasUiPart(scene, "dg-debug")) {
    debugBtn.container.add(
      scene.add.image(0, -8, uiPartKey("dg-debug")).setDisplaySize(24, 24),
    );
  }
  debugBtn.container.add(
    scene.add
      .text(
        0,
        tl.debugH / 2 - 12,
        "DEBUG",
        uiTextStyle(scene, {
          fontSize: "12px",
          color: "#cdbf9f",
          stroke: "#0b0806",
          strokeThickness: 2,
        }),
      )
      .setOrigin(0.5),
  );
  registerUi(debugBtn.container);
  uiBlockers.push(debugBtn.container);
  const settingsBtn = createTouchButton(
    scene,
    tl.settingsX + tl.settingsW / 2,
    tl.settingsY + tl.settingsH / 2,
    "",
    () => {
      playUiSfx(scene, "click");
      deps.onOpenSettings();
    },
    {
      width: tl.settingsW,
      height: tl.settingsH,
      depth: DEFENSE_UI_DEPTH.hud,
      fontSize: "9px",
      fillColor: 0x1c1714,
      strokeColor: 0x1c1714,
      tapPadding: 6,
    },
  );
  frameTouchButton(
    scene,
    settingsBtn.container,
    "btn",
    tl.settingsW,
    tl.settingsH,
  );
  if (hasUiPart(scene, "dg-update")) {
    settingsBtn.container.add(
      scene.add.image(0, -8, uiPartKey("dg-update")).setDisplaySize(22, 22),
    );
  }
  settingsBtn.container.add(
    scene.add
      .text(
        0,
        tl.settingsH / 2 - 11,
        "SETTINGS",
        uiTextStyle(scene, {
          fontSize: "9px",
          color: "#cdbf9f",
          stroke: "#0b0806",
          strokeThickness: 2,
        }),
      )
      .setOrigin(0.5),
  );
  settingsBtn.container.setData("testid", "defense-settings");
  registerUi(settingsBtn.container);
  uiBlockers.push(settingsBtn.container);
  const { potionBtn, bombBtn, leaveEndlessBtn } = createDefenseHudActionButtons(
    {
      scene,
      safe,
      // Round buttons sit just above the bottom strip, inside the play area.
      rowY:
        playArea.y +
        playArea.height -
        scaleUiY(8) -
        DEFENSE_CONSUMABLE_BUTTON.height / 2,
      showLeave: deps.endless || deps.wavePlanner || deps.reverseSiege === true,
      onUsePotion: deps.onUsePotion,
      onUseBomb: deps.onUseBomb,
      onLeave: deps.onLeaveEndless,
    },
    (go) => {
      registerUi(go);
      uiBlockers.push(go);
    },
  );

  // One button per gear ability: two actives get two independent buttons.
  const actionRowY = combatDebugButtonPosition(scene, safe).y;
  const activeAbilities = gearActiveAbilities();
  const activeAbilityBtns = activeAbilities.map((ability, i) => {
    const slot = defenseActionRowPosition(scene, safe, 2 + i, actionRowY);
    const btn = new ActiveAbilityButton(
      scene,
      slot.x,
      slot.y,
      ability.name,
      () => {
        playUiSfx(scene, "click");
        deps.onUseActive(ability.id);
      },
      activeAbilities.length === 1
        ? "defense-active-ability"
        : `defense-active-ability-${ability.id}`,
    );
    btn.abilityId = ability.id;
    btn.setVisible(true);
    registerUi(btn.container);
    uiBlockers.push(btn.container);
    return btn;
  });

  // Gravecall's charge is pinned to the right corner, out of the wrapping row.
  const reviveBtn = deps.onRevive
    ? new AllyReviveButton(
        scene,
        defenseReviveButtonX(scene, safe),
        actionRowY,
        () => {
          playUiSfx(scene, "click");
          deps.onRevive!();
        },
      )
    : null;
  if (reviveBtn) {
    registerUi(reviveBtn.btn.container);
    uiBlockers.push(reviveBtn.btn.container);
  }

  const squadOrderBtn = deps.onCycleSquadOrder
    ? new AllySquadOrderButton(
        scene,
        playArea.x + 12 + scaleUiX(38),
        playArea.y + 56,
        "defense-squad-order",
        () => {
          playUiSfx(scene, "click");
          deps.onCycleSquadOrder!();
        },
      )
    : null;
  if (squadOrderBtn) {
    squadOrderBtn.refresh({
      visible: false,
      order: normalizeAllySquadOrder(deps.getSquadOrder?.()),
    });
    registerUi(squadOrderBtn.btn.container);
    uiBlockers.push(squadOrderBtn.btn.container);
  }

  const minimap = new DefenseMinimap(scene, registerUi);
  const minimapLayout = defenseMinimapLayout(scene, safe);
  minimap.addFrame(scene, minimapLayout, registerUi);
  publishHudDebug({ minimap: minimapLayout });

  const w = scene.scale.width;
  const h = scene.scale.height;
  const spellRect = spellBar.getScreenRect();
  const uiMask = buildCombatStickUiMask(
    scene,
    chrome,
    spellRect,
    debugBtn.container,
  );
  const minimapRect = defenseMinimapScreenRect(scene, safe);
  const playBelowY = playArea.y + playArea.height;
  const stick = new VirtualStick(scene, {
    blockers: uiBlockers,
    excludeZones: [
      { x: 0, y: 0, width: w, height: playArea.y },
      { x: 0, y: playBelowY, width: w, height: Math.max(0, h - playBelowY) },
    ],
    dragThresholdPx: chrome.stickDragThreshold,
    radius: chrome.stickRadius,
    registerUiDraw: registerUi,
  });

  // Minimap visibility and its stick-blocking rect follow chrome and the toggle.
  const syncMinimap = (chromeVisible: boolean) => {
    const showMap = chromeVisible && showMinimap(scene.registry);
    minimap.setVisible(showMap);
    stick.setUiScreenRects(showMap ? [...uiMask, minimapRect] : [...uiMask]);
  };
  syncMinimap(true);

  refreshModeToggle = (mode: AttackMode) => {
    modeToggle.setLabel(attackModeValue(mode));
    modeToggle.setOn(mode === "ranged" || mode === "auto");
  };

  refreshAutoToggle = () => {
    const on = deps.getAutoAttackEnabled();
    autoToggle.setOn(on);
    autoToggle.setLabel(on ? "ON" : "OFF");
  };

  const setHudChromeVisible = (visible: boolean) => {
    hudText.setVisible(visible);
    topHud.setVisible(visible);
    talentBuffBar.setVisible(visible);
    debugBtn.container.setVisible(visible);
    settingsBtn.container.setVisible(visible);
    for (const btn of activeAbilityBtns) btn.setVisible(visible);
    reviveBtn?.setChromeVisible(visible);
    squadOrderBtn?.setChromeVisible(visible);
    if (!visible) {
      potionBtn?.container.setVisible(false);
      bombBtn?.container.setVisible(false);
      spellBar.setAimedSpell(null);
    }
    hudChrome?.setVisible(visible);
    syncMinimap(visible);
    castBar.setVisible(visible);
    attackButton.setVisible(visible);
    modeToggle.container.setVisible(visible);
    autoToggle.container.setVisible(visible);
    for (const c of spellBar.getUiContainers()) {
      c.setVisible(visible);
    }
    for (const go of spellBar.getAimHighlightObjects()) {
      (
        go as Phaser.GameObjects.GameObject &
          Phaser.GameObjects.Components.Visible
      ).setVisible(visible);
    }
  };

  refreshModeToggle(deps.player.mode);
  refreshAutoToggle();

  const aimTint = createAimEdgeTint(scene, playArea, DEFENSE_UI_DEPTH.hud - 1);
  if (aimTint.image) registerUi(aimTint.image);
  const setGroundAim = (spellId: string | null) => {
    spellBar.setAimedSpell(spellId);
    aimTint.setVisible(spellId !== null);
  };

  return {
    safe,
    hudChrome,
    attackButton,
    modeToggle,
    autoToggle,
    spellCaster,
    castBar,
    spellBar,
    hudText,
    topHud,
    talentBuffBar,
    debugBtn,
    settingsBtn,
    potionBtn,
    bombBtn,
    activeAbilityBtns,
    reviveBtn,
    squadOrderBtn,
    leaveEndlessBtn,
    minimap,
    minimapLayout,
    stick,
    uiBlockers,
    refreshModeToggle,
    refreshAutoToggle,
    setHudChromeVisible,
    setGroundAim,
  };
}

export type DefenseHudTextInput = {
  header: string;
  wallHp: number;
  playerHp: number;
  playerHpMax: number;
  infiniteHp: boolean;
  invulnerable: boolean;
  livingEnemies: number;
  hasFocus: boolean;
  mode: AttackMode;
  autoAttackEnabled: boolean;
  castPhase: "windup" | "channeling" | null;
  castPct: number;
  attackPhase: string;
};

/** Four-line night HUD text (header/wall, HP, enemies/mode, cast or hint line). */
export function formatDefenseHudText(input: DefenseHudTextInput): string {
  const focus = input.hasFocus ? " (focus)" : "";
  const mode =
    input.mode === "melee"
      ? "Melee"
      : input.mode === "ranged"
        ? "Ranged"
        : "Auto combat";
  const auto = input.autoAttackEnabled ? "ON" : "OFF";
  const castLine = (() => {
    if (!input.castPhase) {
      return input.attackPhase !== "idle" ? `ATK: ${input.attackPhase}` : "";
    }
    const verb = input.castPhase === "windup" ? "Casting" : "Channeling";
    return `${verb}… ${input.castPct}%`;
  })();
  return [
    `${input.header} · Wall ${Math.max(0, Math.floor(input.wallHp))}`,
    `HP ${Math.floor(input.playerHp)}/${input.playerHpMax}${input.infiniteHp ? " · ∞" : ""}${input.invulnerable ? " (i-frames)" : ""}`,
    `Enemies ${input.livingEnemies}${focus} · ${mode} · Auto ${auto}`,
    castLine,
  ]
    .filter(Boolean)
    .join("\n");
}
