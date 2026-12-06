import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Guard rails for authored wave composition.
 *
 * `scripts/enemy-challenge.mjs` prices a night, so it only notices a group that
 * still names a real enemy with a real count. It cannot see a group left on an
 * enemy that was deleted, a count edited down to zero, a spawn time that became
 * NaN, or a reward that lost a digit — the mistakes a re-authoring pass makes.
 * These bounds sit outside the shipped curve (nights 1–20, 4–223 bodies,
 * 70–2000 gold, groups of 1–27) on purpose: they catch accidents, not a
 * deliberate difficulty change.
 */
const SANE = {
  rewardGold: { min: 20, max: 5000 },
  bodiesPerNight: { min: 1, max: 300 },
  countPerGroup: { min: 1, max: 40 },
  atMs: { min: 0, max: 120_000 },
  intervalMs: { min: 0, max: 60_000 },
} as const;

type Group = {
  enemyId: string;
  count: number;
  atMs: number;
  intervalMs: number;
};

type Wave = { rewardGold: number; groups: Group[] };

const dataDir = path.join(process.cwd(), "public/data");

const readJson = <T>(name: string): T =>
  JSON.parse(readFileSync(path.join(dataDir, name), "utf8")) as T;

const waves = readJson<Record<string, Wave>>("waves.json");
const enemies = readJson<Record<string, unknown>>("enemies.json");
const nightNumbers = Object.keys(waves)
  .map(Number)
  .sort((a, b) => a - b);

const groupSeats = nightNumbers.flatMap((night) =>
  (waves[String(night)]?.groups ?? []).map((group, index) => ({
    night,
    index,
    group,
  })),
);

const seatLabel = (seat: (typeof groupSeats)[number]): string =>
  `night ${seat.night} group ${seat.index} (${seat.group.enemyId})`;

const bodiesIn = (night: number): number =>
  (waves[String(night)]?.groups ?? []).reduce(
    (total, group) => total + group.count,
    0,
  );

const wavesDoc = readFileSync(
  path.join(process.cwd(), "docs/WAVES.md"),
  "utf8",
);

/**
 * Rows of the `| Night | rewardGold | Summary |` table in `docs/WAVES.md`.
 * The summaries are prose about composition and are not held to the data here:
 * most rows were authored against an older curve and several still state body
 * and HP totals that no longer match `waves.json`. The reward column is the
 * one every row states exactly, so it is the one this file can hold.
 */
const docRows = (() => {
  const rows = new Map<number, { rewardGold: number; summary: string }>();
  for (const line of wavesDoc.split("\n")) {
    const cells = line.split("|").map((cell) => cell.trim());
    if (cells.length !== 5) continue;
    const night = Number(cells[1]);
    const rewardGold = Number(cells[2]);
    if (!Number.isInteger(night) || !Number.isInteger(rewardGold)) continue;
    rows.set(night, { rewardGold, summary: cells[3] ?? "" });
  }
  return rows;
})();

describe("waves.json", () => {
  it("authors every night from 1 to the last one, without gaps", () => {
    const last = nightNumbers[nightNumbers.length - 1] ?? 0;
    expect(nightNumbers).toEqual(
      Array.from({ length: last }, (_, index) => index + 1),
    );
  });

  it("ships at least one group per night", () => {
    for (const night of nightNumbers) {
      const groups = waves[String(night)]?.groups ?? [];
      expect(groups.length, `night ${night} has no groups`).toBeGreaterThan(0);
    }
  });

  it("names an enemy that exists in enemies.json in every group", () => {
    for (const seat of groupSeats) {
      expect(
        Object.hasOwn(enemies, seat.group.enemyId),
        `${seatLabel(seat)} has no row in enemies.json`,
      ).toBe(true);
    }
  });

  it("spawns at least one body in every group", () => {
    for (const seat of groupSeats) {
      expect(
        Number.isInteger(seat.group.count),
        `${seatLabel(seat)} count is not an integer`,
      ).toBe(true);
      expect(
        seat.group.count,
        `${seatLabel(seat)} count`,
      ).toBeGreaterThanOrEqual(SANE.countPerGroup.min);
      expect(seat.group.count, `${seatLabel(seat)} count`).toBeLessThanOrEqual(
        SANE.countPerGroup.max,
      );
    }
  });

  it("keeps atMs and intervalMs finite and non-negative in every group", () => {
    for (const seat of groupSeats) {
      for (const field of ["atMs", "intervalMs"] as const) {
        const value = seat.group[field];
        const range = SANE[field];
        expect(
          Number.isFinite(value),
          `${seatLabel(seat)} ${field} is not a finite number`,
        ).toBe(true);
        expect(value, `${seatLabel(seat)} ${field}`).toBeGreaterThanOrEqual(
          range.min,
        );
        expect(value, `${seatLabel(seat)} ${field}`).toBeLessThanOrEqual(
          range.max,
        );
      }
    }
  });

  it("pays every night a reward inside the sane gold range", () => {
    for (const night of nightNumbers) {
      const reward = waves[String(night)]?.rewardGold;
      expect(
        Number.isInteger(reward),
        `night ${night} rewardGold is not an integer`,
      ).toBe(true);
      expect(reward, `night ${night} rewardGold`).toBeGreaterThanOrEqual(
        SANE.rewardGold.min,
      );
      expect(reward, `night ${night} rewardGold`).toBeLessThanOrEqual(
        SANE.rewardGold.max,
      );
    }
  });

  it("keeps every night's body total inside the sane range", () => {
    for (const night of nightNumbers) {
      const bodies = bodiesIn(night);
      expect(bodies, `night ${night} body total`).toBeGreaterThanOrEqual(
        SANE.bodiesPerNight.min,
      );
      expect(bodies, `night ${night} body total`).toBeLessThanOrEqual(
        SANE.bodiesPerNight.max,
      );
    }
  });
});

describe("docs/WAVES.md", () => {
  it("has one row per authored night", () => {
    expect([...docRows.keys()].sort((a, b) => a - b)).toEqual(nightNumbers);
  });

  it("matches every documented reward to waves.json", () => {
    for (const night of nightNumbers) {
      expect(
        docRows.get(night)?.rewardGold,
        `night ${night} documented rewardGold`,
      ).toBe(waves[String(night)]?.rewardGold);
    }
  });
});
