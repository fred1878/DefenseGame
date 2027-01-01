import type { DamageType } from "../combat/rules/damageTypes";

export type EnemyHpStatus =
  | "stunned"
  | "rooted"
  | "slowed"
  | "cursed"
  | "burn"
  | "shadow"
  | "frost"
  | "bleed"
  | "brittle";

export type EnemyStatusHpConfig = {
  /** Highest priority first: the first active status colours the whole fill. */
  readonly priority: readonly {
    readonly status: EnemyHpStatus;
    readonly color: { readonly fill: number; readonly lit: number };
  }[];
  /** Which status a damage-over-time tick of each type shows as. */
  readonly dotStatus: Readonly<Record<DamageType, EnemyHpStatus | null>>;
};

const ICY = { fill: 0x16c5d6, lit: 0xa5f3fc };
const CHILLED = { fill: 0x93c5fd, lit: 0xdbeafe };
const CURSED = { fill: 0x9333ea, lit: 0xd8b4fe };
const BURN = { fill: 0xf97316, lit: 0xfdba74 };
const BLEED = { fill: 0x4f0716, lit: 0x7c0d24 };

/** Control effects first, then curses and damage over time. */
export const ENEMY_STATUS_HP: EnemyStatusHpConfig = {
  priority: [
    { status: "stunned", color: ICY },
    { status: "rooted", color: ICY },
    { status: "slowed", color: CHILLED },
    { status: "cursed", color: CURSED },
    { status: "burn", color: BURN },
    { status: "shadow", color: CURSED },
    { status: "frost", color: CHILLED },
    { status: "bleed", color: BLEED },
    { status: "brittle", color: CHILLED },
  ],
  dotStatus: {
    impact: "bleed",
    slashing: "bleed",
    piercing: "bleed",
    bludgeoning: "bleed",
    fire: "burn",
    frost: "frost",
    shadow: "shadow",
    lightning: null,
    water: null,
    arcane: null,
  },
};
