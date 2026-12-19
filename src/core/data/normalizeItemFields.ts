/**
 * Checked singles for the `items.json` loader: one colour, one damage type,
 * one affix param, one positive count, and the record walk every table shares.
 */
import type { DamageType } from "../../combat/rules/DamageSystem";
import { DAMAGE_TYPES } from "../../combat/rules/damageTypes";
import {
  requireOneOf,
  ConfigLoadError,
  requireFiniteNumber,
  requireRecord,
} from "./configValidation";
import { type AffixParam, isWholeBandParam } from "../../gear/gearTypes";

export function requireDamageType(value: unknown, path: string): DamageType {
  return requireOneOf(value, DAMAGE_TYPES, path);
}

/** Parse `#rrggbb` to 0xRRGGBB. */
export function parseHexColor(value: unknown, path: string): number {
  if (typeof value !== "string" || !/^#[0-9a-fA-F]{6}$/.test(value)) {
    throw new ConfigLoadError(`Expected #rrggbb colour at ${path}`);
  }
  return Number.parseInt(value.slice(1), 16);
}

export const num = (row: Record<string, unknown>, key: string, path: string) =>
  requireFiniteNumber(row[key], `${path}.${key}`);

/** Checked value of one affix param, band end or plain number. */
function paramValue(
  value: unknown,
  at: string,
  opts: { maxPct?: boolean; min?: number },
): number {
  const n = requireFiniteNumber(value, at);
  if (opts.maxPct && (n < 0 || n > 100)) {
    throw new ConfigLoadError(`${at} must be 0–100`);
  }
  if (opts.min !== undefined && n < opts.min) {
    throw new ConfigLoadError(`${at} must be >= ${opts.min}`);
  }
  return n;
}

/**
 * An affix effect param: a plain number, or a `{ min, max }` band that rolls
 * once per item (inclusive both ends). A count or a millisecond window must be
 * whole, in a band or not; every other field may carry fractional ends and
 * rolls to 2 decimals. `wholeKey` names the saved param where the field's own
 * key is not one (`ramp.decayMs`, a rider's args). The rolled value is saved
 * on the affix roll; items from before bands existed use the midpoint.
 */

export function param(
  row: Record<string, unknown>,
  key: string,
  path: string,
  opts: { maxPct?: boolean; min?: number; wholeKey?: string } = {},
): AffixParam {
  const at = `${path}.${key}`;
  const whole = isWholeBandParam(opts.wholeKey ?? key);
  const checked = (value: unknown, valueAt: string): number => {
    const n = paramValue(value, valueAt, opts);
    if (whole && !Number.isInteger(n)) {
      throw new ConfigLoadError(`${valueAt} must be a whole number`);
    }
    return n;
  };
  const raw = row[key];
  if (typeof raw === "number") return checked(raw, at);
  const band = requireRecord(raw, at);
  const min = checked(band.min, `${at}.min`);
  const max = checked(band.max, `${at}.max`);
  if (min > max) throw new ConfigLoadError(`${at}.max must be >= min`);
  return { min, max };
}

/** Optional positive integer (`aegis.charges`); authored 0, fractions or junk throw. */
export function optionalPositiveInt(
  row: Record<string, unknown>,
  key: string,
  path: string,
): number | undefined {
  if (row[key] === undefined) return undefined;
  const n = num(row, key, path);
  if (!Number.isInteger(n) || n < 1) {
    throw new ConfigLoadError(`${path}.${key} must be a positive integer`);
  }
  return n;
}

/** A positive number field (`cooldownMs`, `intervalMs`); 0 and negatives throw. */
export function requirePositive(
  row: Record<string, unknown>,
  key: string,
  path: string,
): number {
  const n = num(row, key, path);
  if (n <= 0) throw new ConfigLoadError(`${path}.${key} must be > 0`);
  return n;
}

/** An optional positive number field (`thermalShock.buffMs`); absent stays absent. */
export function optionalPositive(
  row: Record<string, unknown>,
  key: string,
  path: string,
): number | undefined {
  return row[key] === undefined ? undefined : requirePositive(row, key, path);
}

/** A positive integer field (`everyHits`, `jumps`); fractions and 0 throw. */
export function requirePositiveInt(
  row: Record<string, unknown>,
  key: string,
  path: string,
): number {
  const n = num(row, key, path);
  if (!Number.isInteger(n) || n < 1) {
    throw new ConfigLoadError(`${path}.${key} must be a positive integer`);
  }
  return n;
}

/**
 * The reaction / trigger mechanics, split from the stat-like kinds so the main
 * row normalizer stays small. Returns null for a kind it does not own.
 */

export function mapRecord<T>(
  raw: unknown,
  path: string,
  fn: (id: string, value: unknown) => T,
): Record<string, T> {
  const rec = requireRecord(raw, path);
  return Object.fromEntries(
    Object.entries(rec).map(([id, value]) => [id, fn(id, value)]),
  );
}
