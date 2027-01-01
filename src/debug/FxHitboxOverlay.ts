import type Phaser from "phaser";
import { onGameEvent, type SpellHitArea } from "../core/gameEvents";
import { worldUnit } from "../config/worldScale";
import { projectileArcadeRadiusPx } from "../entities/Projectile";
import { drawDebugDisc, drawDebugSegment, drawDebugWedge } from "./debugShapes";

/** How long a resolved spell hit area stays drawn (ms). */
export const FX_HITBOX_HOLD_MS = 1400;

const HIT_STYLE = {
  fill: 0xff2d2d,
  fillAlpha: 0.1,
  lineWidth: 2,
  line: 0xff3b3b,
  lineAlpha: 0.95,
};
const ZONE_STYLE = {
  fill: 0x22d3ee,
  fillAlpha: 0.06,
  lineWidth: 2,
  line: 0x22d3ee,
  lineAlpha: 0.95,
};
const SHOT_STYLE = {
  fill: 0xf0abfc,
  fillAlpha: 0.2,
  lineWidth: 1.5,
  line: 0xf0abfc,
  lineAlpha: 0.95,
};
const WALL_COLOR = 0xfde047;

type Held = { area: SpellHitArea; ageMs: number };

/** Live combat shapes the overlay redraws every frame. */
export type FxHitboxSources = {
  groundZones?: readonly { x: number; y: number; radiusWu: number }[];
  projectiles?: readonly {
    sprite: { x: number; y: number; active?: boolean };
    blastRadiusWu?: number | undefined;
  }[];
  enemyProjectiles?: readonly {
    sprite: { x: number; y: number; active?: boolean };
    blastRadiusWu?: number | undefined;
    lobAimX?: number | undefined;
    lobAimY?: number | undefined;
  }[];
  enemies?: readonly {
    sprite?: { active?: boolean } | null;
    arrowRain?:
      | {
          telegraph?:
            | { zoneX: number; zoneY: number; zoneRadius: number }
            | undefined;
        }
      | undefined;
    lobber?:
      | {
          telegraph?:
            | { zoneX: number; zoneY: number; zoneRadius: number }
            | undefined;
        }
      | undefined;
  }[];
  iceWalls?: readonly {
    sprite: {
      x: number;
      y: number;
      active?: boolean;
      displayWidth: number;
      rotation: number;
    };
  }[];
};

/**
 * Dev-only overlay (`?hitboxes=1`): outlines the hit area the combat code
 * actually uses, on top of the effect art. Spell disks and wedges come from
 * the `spellHitArea` event the damage code emits; zones, enemy telegraphs,
 * shot bodies and ice walls are read from live state each frame.
 */
export class FxHitboxOverlay {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly held: Held[] = [];
  private readonly stop: () => void;

  constructor(scene: Phaser.Scene) {
    this.g = scene.add.graphics().setDepth(44);
    this.stop = onGameEvent("spellHitArea", (area) => {
      this.held.push({ area, ageMs: 0 });
      if (this.held.length > 32) this.held.shift();
    });
  }

  graphics(): Phaser.GameObjects.Graphics {
    return this.g;
  }

  draw(deltaMs: number, src: FxHitboxSources): void {
    const g = this.g;
    g.clear();
    for (const h of this.held) h.ageMs += deltaMs;
    while (this.held.length > 0 && this.held[0]!.ageMs >= FX_HITBOX_HOLD_MS) {
      this.held.shift();
    }
    for (const { area } of this.held) drawHitArea(g, area);
    for (const z of src.groundZones ?? []) {
      drawDebugDisc(g, z.x, z.y, z.radiusWu, ZONE_STYLE);
    }
    drawEnemyTelegraphs(g, src.enemies ?? []);
    drawShots(g, src);
    drawIceWalls(g, src.iceWalls ?? []);
  }

  destroy(): void {
    this.stop();
    this.held.length = 0;
    this.g.destroy();
  }
}

type Gfx = Phaser.GameObjects.Graphics;

function drawHitArea(g: Gfx, area: SpellHitArea): void {
  if (area.kind === "disk") {
    drawDebugDisc(g, area.x, area.y, area.radius, HIT_STYLE);
    return;
  }
  drawDebugWedge(
    g,
    area.x,
    area.y,
    area.range,
    area.facing - area.halfArc,
    area.facing + area.halfArc,
    HIT_STYLE,
  );
}

function drawEnemyTelegraphs(
  g: Gfx,
  enemies: NonNullable<FxHitboxSources["enemies"]>,
): void {
  for (const e of enemies) {
    if (e.sprite?.active === false) continue;
    for (const t of [e.arrowRain?.telegraph, e.lobber?.telegraph]) {
      if (t) drawDebugDisc(g, t.zoneX, t.zoneY, t.zoneRadius, ZONE_STYLE);
    }
  }
}

function drawShots(g: Gfx, src: FxHitboxSources): void {
  const registry = g.scene.registry;
  const shotR = projectileArcadeRadiusPx(registry);
  for (const p of src.projectiles ?? []) {
    if (p.sprite.active !== false) {
      drawDebugDisc(g, p.sprite.x, p.sprite.y, shotR, SHOT_STYLE);
    }
  }
  for (const p of src.enemyProjectiles ?? []) {
    if (p.sprite.active === false) continue;
    drawDebugDisc(g, p.sprite.x, p.sprite.y, shotR, SHOT_STYLE);
    if (
      p.blastRadiusWu !== undefined &&
      p.lobAimX !== undefined &&
      p.lobAimY !== undefined
    ) {
      drawDebugDisc(
        g,
        p.lobAimX,
        p.lobAimY,
        worldUnit(p.blastRadiusWu, registry),
        ZONE_STYLE,
      );
    }
  }
}

function drawIceWalls(
  g: Gfx,
  walls: NonNullable<FxHitboxSources["iceWalls"]>,
): void {
  for (const { sprite: s } of walls) {
    if (s.active === false) continue;
    const half = s.displayWidth / 2;
    const dx = Math.cos(s.rotation) * half;
    const dy = Math.sin(s.rotation) * half;
    drawDebugSegment(
      g,
      s.x - dx,
      s.y - dy,
      s.x + dx,
      s.y + dy,
      3,
      WALL_COLOR,
      0.95,
    );
  }
}
