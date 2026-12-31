import Phaser from "phaser";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setAdventureActorScale, worldUnit } from "../../config/worldScale";
import { combustionTargetDisplaySize } from "../../content/combustionFxAssets";
import { createRng } from "../../core/rng";
import { DefenseConsumables } from "../../scenes/defense/DefenseConsumables";
import { DefensePlayerCombat } from "../../scenes/defense/DefensePlayerCombat";
import {
  asScene,
  fakeGameObject,
  fakeScene,
  type TweenConfig,
  type FakeGameObject,
} from "../../test/fakeScene";
import { GroundTargetReticle } from "../../ui/hud/GroundTargetReticle";
import type { PlayerProjectile } from "../../entities/Projectile";
import { EnemySpellStatusMap } from "../rules/enemySpellStatus";
import {
  spawnArrowRainTelegraph,
  updateArrowRainTelegraph,
} from "./ArrowRainTelegraph";
import { stampBattlefieldDecal } from "./BattlefieldDecals";
import { showChainLightningFx } from "./ChainLightningFx";
import { EnemyBurnFxController } from "./EnemyBurnFx";
import { EnemyCurseFxController } from "./EnemyCurseFx";
import { EnemyIceRootFxController } from "./EnemyIceRootFx";
import { EnemyIceStunFxController } from "./EnemyIceStunFx";
import {
  playFlamestrikeFirePillarBurst,
  spawnFlamestrikeGroundFlamesLinger,
} from "./FlamestrikePvfx";
import { showGearAuraPulseFx, showGearDetonationFx } from "./GearReactionFx";
import { playIceShatterBursts } from "./IceShatterBurstFx";
import {
  playIceWallSegmentEndFx,
  playIceWallSegmentSpawnFx,
} from "./IceWallEndFx";
import {
  spawnEnemySpawnFx,
  spawnPlayerMeleeHitFx,
  spawnWallImpactFx,
} from "./ImpactDebrisFx";
import { SpellBlizzardChannelFx } from "./SpellBlizzardChannelFx";
import { showSpellConeFx } from "./SpellConeFx";
import { playFireBoltImpactFx } from "./SpellFireBoltImpactFx";
import { showFlashHealPulseFx } from "./SpellFlashHealFx";
import {
  spawnSpellGroundAoeTelegraph,
  updateSpellGroundAoeTelegraph,
} from "./SpellGroundAoeTelegraph";
import { SpellHealChannelFx } from "./SpellHealChannelFx";
import {
  attachIceBoltProjectileFx,
  playIceBoltHitFx,
} from "./SpellIceBoltProjectileFx";
import { playLightningBoltImpactFx } from "./SpellLightningBoltImpactFx";
import { attachPvfxProjectileFx } from "./SpellPvfxProjectileFx";
import { playShadowBoltImpactFx } from "./SpellShadowBoltImpactFx";
import { spawnZoneImpactBurst } from "./ZoneImpactBurst";
import { HOLY_FX_TEXTURE } from "../../content/holyFxAssets";

const CX = 300;
const CY = 400;
const palette = { fill: 0x112233, stroke: 0x445566, inner: 0x778899 };

type Fixture = {
  scene: Phaser.Scene;
  fake: ReturnType<typeof fakeScene>;
  scale: number;
};

function fixture(scale?: number): Fixture {
  const fake = fakeScene();
  fake.textures.exists = () => true;
  fake.anims.exists = () => true;
  const scene = asScene(fake);
  if (scale !== undefined) {
    setAdventureActorScale(scene.registry, scale);
    scene.registry.set("worldPixelScale", 2);
  }
  return { scene, fake, scale: scale ?? 1 };
}

function projectile(): PlayerProjectile {
  const sprite = fakeGameObject("sprite", [CX, CY, "fixture-shot"]);
  return { sprite } as unknown as PlayerProjectile;
}

function statusCase(
  Controller:
    | typeof EnemyBurnFxController
    | typeof EnemyCurseFxController
    | typeof EnemyIceRootFxController
    | typeof EnemyIceStunFxController,
  apply: (s: EnemySpellStatusMap, id: string) => void,
) {
  return ({ scene, fake }: Fixture) => {
    const status = new EnemySpellStatusMap();
    const body = fakeGameObject("sprite", [CX, CY, "fixture-enemy"]);
    const enemies = [
      {
        id: "fixture",
        sprite: body as unknown as Phaser.Physics.Arcade.Sprite,
      },
    ];
    apply(status, "fixture");
    const fx = new (Controller as typeof EnemyBurnFxController)(scene);
    fx.tick(enemies, status);
    // A later frame repositions or plays the release art.
    fake.time.now = 6000;
    status.tick(6000);
    fx.tick(enemies, status);
  };
}

/** Inline gameplay fixtures: every FX is drawn relative to the same centre. */
const cases: Array<[string, (f: Fixture) => void]> = [
  [
    "arrow rain telegraph",
    ({ scene, scale }) => {
      const t = spawnArrowRainTelegraph(
        scene,
        CX,
        CY,
        1000,
        100 * scale,
        palette,
      );
      updateArrowRainTelegraph(t, 200, false);
    },
  ],
  [
    "small battlefield decal",
    ({ scene, scale }) => stampBattlefieldDecal(scene, CX, CY, 2 * scale),
  ],
  [
    "blast battlefield decal",
    ({ scene, scale }) => stampBattlefieldDecal(scene, CX, CY, 120 * scale),
  ],
  [
    "chain lightning",
    ({ scene, scale }) =>
      showChainLightningFx(scene, { x: CX, y: CY }, [
        { x: CX + 100 * scale, y: CY },
        { x: CX + 100 * scale, y: CY + 80 * scale },
      ]),
  ],
  [
    "burn status",
    statusCase(EnemyBurnFxController, (s, id) =>
      s.applyDot(id, 4, 9000, "fire"),
    ),
  ],
  [
    "curse status",
    statusCase(EnemyCurseFxController, (s, id) => s.applyCurse(id, 25, 9000)),
  ],
  [
    "ice root and release",
    statusCase(EnemyIceRootFxController, (s, id) => s.applyRoot(id, 1000)),
  ],
  [
    "ice stun and release",
    statusCase(EnemyIceStunFxController, (s, id) => s.applyStun(id, 1000)),
  ],
  ...([12, 240] as const).map((radius): [string, (f: Fixture) => void] => [
    `flamestrike radius ${radius}`,
    ({ scene, scale }) => {
      playFlamestrikeFirePillarBurst(scene, CX, CY, radius * scale);
      spawnFlamestrikeGroundFlamesLinger(scene, CX, CY, radius * scale);
    },
  ]),
  [
    "gear reactions",
    ({ scene, scale }) => {
      showGearAuraPulseFx(scene, CX, CY, 80 * scale, "fire");
      showGearDetonationFx(scene, CX, CY, 80 * scale, "fire");
    },
  ],
  ["ice shatter", ({ scene }) => playIceShatterBursts(scene, CX, CY)],
  [
    "ice wall segments",
    ({ scene }) => {
      playIceWallSegmentSpawnFx(scene, CX, CY);
      playIceWallSegmentEndFx(scene, CX, CY);
    },
  ],
  [
    "wall impact debris",
    ({ scene }) => {
      spawnWallImpactFx(scene, CX, CY, "stone");
    },
  ],
  ["melee hit", ({ scene }) => spawnPlayerMeleeHitFx(scene, CX, CY, 0)],
  ["enemy spawn", ({ scene }) => spawnEnemySpawnFx(scene, CX, CY)],
  [
    "blizzard",
    ({ scene, scale }) =>
      new SpellBlizzardChannelFx(scene).start(
        CX,
        CY,
        150 * scale,
        "fixture-blizzard",
      ),
  ],
  [
    "cone",
    ({ fake, scene }) => {
      fake.textures.exists = () => false;
      showSpellConeFx(scene, CX, CY, 0, 180, 70);
    },
  ],
  ["fire bolt impact", ({ scene }) => playFireBoltImpactFx(scene, CX, CY)],
  ["flash heal", ({ scene }) => showFlashHealPulseFx(scene, CX, CY)],
  [
    "flash heal fallback",
    ({ fake, scene }) => {
      fake.textures.exists = (key: string) => key !== HOLY_FX_TEXTURE.impact;
      showFlashHealPulseFx(scene, CX, CY);
    },
  ],
  [
    "spell ground telegraph",
    ({ scene, scale }) => {
      const t = spawnSpellGroundAoeTelegraph(
        scene,
        CX,
        CY,
        100 * scale,
        palette,
        1000,
      );
      updateSpellGroundAoeTelegraph(t, 200, "windup", 0.2);
    },
  ],
  [
    "heal channel",
    ({ scene }) => {
      const fx = new SpellHealChannelFx(scene);
      fx.start(CX, CY);
      fx.follow(CX, CY);
    },
  ],
  [
    "ice bolt",
    ({ scene }) => {
      attachIceBoltProjectileFx(scene, projectile());
      playIceBoltHitFx(scene, CX, CY, 0);
    },
  ],
  [
    "lightning bolt impact",
    ({ scene }) => playLightningBoltImpactFx(scene, CX, CY),
  ],
  ...[
    "fx_pvfx_arrow_flight",
    "fx_pvfx_fireball_flight",
    "fx_pvfx_lightning_flight",
    "fx_pvfx_shadow_bolt_flight",
  ].map((texture): [string, (f: Fixture) => void] => [
    `projectile ${texture}`,
    ({ scene }) => attachPvfxProjectileFx(scene, projectile(), texture),
  ]),
  ["shadow bolt impact", ({ scene }) => playShadowBoltImpactFx(scene, CX, CY)],
  [
    "zone impact",
    ({ scene, scale }) =>
      spawnZoneImpactBurst(scene, CX, CY, 100 * scale, palette),
  ],
  [
    "ground target reticle",
    ({ scene }) => {
      const r = new GroundTargetReticle(scene);
      r.showAt(CX, CY, GroundTargetReticle.radiusForSpell(scene, 150), "fire");
    },
  ],
  [
    "thrown bomb",
    ({ scene }) => {
      const consumables = Object.create(DefenseConsumables.prototype) as {
        host: unknown;
        throwBomb(
          from: { x: number; y: number },
          to: { x: number; y: number },
          bomb: unknown,
          onLand: () => void,
        ): void;
      };
      consumables.host = { scene, registerWorldDraw: () => {} };
      consumables.throwBomb(
        { x: CX, y: CY },
        { x: CX, y: CY },
        { projectile: "fixture-bomb", throwMs: 300 },
        () => {},
      );
    },
  ],
  [
    "blast flash",
    ({ scene }) => {
      const combat = Object.create(
        DefensePlayerCombat.prototype,
      ) as DefensePlayerCombat;
      Object.assign(combat, {
        host: { scene, registerWorldDraw: () => {} },
      });
      combat.flashNova(CX, CY, worldUnit(90, scene.registry), {
        blastTextureKey: "fixture-blast",
        scaleEnd: 1.3,
      });
    },
  ],
];

type Recorder = (o: FakeGameObject, a: unknown[]) => number[];

const px = (v: unknown) => Number(v) - CX;
const py = (v: unknown) => Number(v) - CY;

const recorders: Partial<Record<string, Recorder>> = {
  setDisplaySize: (_o, a) => [Number(a[0]), Number(a[1])],
  setScale: (o, a) =>
    o.kind === "circle" || o.kind === "graphics" ? [] : a.map(Number),
  setRadius: (_o, a) => [Number(a[0])],
  setPosition: (_o, a) => [px(a[0]), py(a[1])],
  lineStyle: (_o, a) => [Number(a[0])],
  fillCircle: (o, a) =>
    o.last("setPosition")
      ? [Number(a[0]), Number(a[1]), Number(a[2])]
      : [px(a[0]), py(a[1]), Number(a[2])],
  strokeCircle: (o, a) =>
    o.last("setPosition")
      ? [Number(a[0]), Number(a[1]), Number(a[2])]
      : [px(a[0]), py(a[1]), Number(a[2])],
  arc: (_o, a) => [px(a[0]), py(a[1]), Number(a[2])],
  moveTo: (_o, a) => [px(a[0]), py(a[1])],
  lineTo: (_o, a) => [px(a[0]), py(a[1])],
  lineBetween: (_o, a) => [px(a[0]), py(a[1]), px(a[2]), py(a[3])],
  fillPoints: (_o, a) =>
    (a[0] as Array<{ x: number; y: number }>).flatMap((p) => [
      px(p.x),
      py(p.y),
    ]),
};

function objectGeometry(o: FakeGameObject): number[] {
  const out: number[] = [];
  if (o.kind === "sprite" || o.kind === "image")
    out.push(px(o.args[0]), py(o.args[1]));
  if (o.kind === "circle") out.push(Number(o.args[2]));
  for (const [method, args] of o.calls) {
    out.push(...(recorders[method]?.(o, args) ?? []));
  }
  return out;
}

function tweenGeometry(cfg: TweenConfig): number[] {
  const t = cfg as unknown as Record<string, unknown>;
  const target = cfg.targets as FakeGameObject;
  const out: number[] = [];
  const isSized = target?.kind === "rectangle" || target?.kind === "image";
  const keys: Array<[string, (v: unknown) => number]> = [
    ["x", px],
    ["y", py],
  ];
  if (isSized)
    keys.push(["scale", Number], ["scaleX", Number], ["scaleY", Number]);
  for (const [key, convert] of keys) {
    if (typeof t[key] === "number") out.push(convert(t[key]));
  }
  return out;
}

/** Flattened geometry, with absolute positions expressed relative to the centre. */
function geometry(f: Fixture, run: (f: Fixture) => void): number[] {
  vi.spyOn(Math, "random").mockImplementation(createRng(1234));
  const math = Phaser.Math as unknown as Record<string, unknown>;
  const previous = math.DEG_TO_RAD;
  math.DEG_TO_RAD = Math.PI / 180;
  try {
    run(f);
  } finally {
    math.DEG_TO_RAD = previous;
    vi.restoreAllMocks();
  }
  return [
    ...f.fake.created.flatMap(objectGeometry),
    ...f.fake.tweenConfigs.flatMap(tweenGeometry),
  ];
}

afterEach(() => {
  vi.restoreAllMocks();
});

(Phaser as unknown as { BlendModes?: Record<string, number> }).BlendModes ??= {
  ADD: 1,
  NORMAL: 0,
};

describe("combat FX actor scale", () => {
  describe.each(cases)("%s", (_name, run) => {
    it.each([0.5, 0.75, 1])(
      "scales every drawn dimension by %s once",
      (scale) => {
        const full = geometry(fixture(1), run);
        const scaled = geometry(fixture(scale), run);
        expect(full.length).toBeGreaterThan(0);
        expect(scaled).toHaveLength(full.length);
        full.forEach((v, i) => {
          expect(scaled[i]).toBeCloseTo(v * scale, 5);
        });
      },
    );

    it("keeps night defense at full size", () => {
      expect(geometry(fixture(), run)).toEqual(geometry(fixture(1), run));
    });
  });

  it.each([0.5, 0.75, 1])(
    "telegraphs match the gameplay radius at %s",
    (scale) => {
      const f = fixture(scale);
      const radius = worldUnit(100, f.scene.registry);
      const t = spawnSpellGroundAoeTelegraph(
        f.scene,
        CX,
        CY,
        radius,
        palette,
        1000,
      );
      updateSpellGroundAoeTelegraph(t, 0, "windup", 0);
      const g = f.fake.made("graphics")[0]!;
      expect(g.callsTo("strokeCircle")[0]).toEqual([CX, CY, 100 * scale]);

      const reticle = new GroundTargetReticle(f.scene);
      reticle.showAt(CX, CY, GroundTargetReticle.radiusForSpell(f.scene, 100));
      const rg = f.fake.made("graphics")[1]!;
      expect(rg.callsTo("fillCircle")[0]).toEqual([CX, CY, 100 * scale]);
    },
  );

  it.each([0.5, 0.75, 1])("scales combustion target art by %s", (scale) => {
    const full = combustionTargetDisplaySize(fixture(1).scene);
    const scaled = combustionTargetDisplaySize(fixture(scale).scene);
    expect(scaled.width).toBeCloseTo(full.width * scale, 5);
    expect(scaled.height).toBeCloseTo(full.height * scale, 5);
    expect(combustionTargetDisplaySize(fixture().scene)).toEqual(full);
  });

  it("resizes pooled impact flashes when the map scale changes", () => {
    const f = fixture(1);
    spawnPlayerMeleeHitFx(f.scene, CX, CY, 0);
    const core = f.fake.made("circle")[0]!;
    const fullRadius = Number(core.args[2]);
    for (const scale of [0.5, 0.75, 1]) {
      for (const t of [...f.fake.tweenConfigs].splice(0)) t.onComplete?.();
      f.fake.tweenConfigs.length = 0;
      setAdventureActorScale(f.scene.registry, scale);
      spawnPlayerMeleeHitFx(f.scene, CX, CY, 0);
      expect(f.fake.made("circle")).toEqual([core]);
      expect(core.last("setRadius")).toEqual([fullRadius * scale]);
    }
  });
});
