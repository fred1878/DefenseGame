export class ConfigLoadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigLoadError";
  }
}

export function requireRecord(
  value: unknown,
  path: string,
): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new ConfigLoadError(`Expected object at ${path}`);
  }
  return value as Record<string, unknown>;
}

export function requireFiniteNumber(value: unknown, path: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new ConfigLoadError(`Missing or invalid number at ${path}`);
  }
  return value;
}

export function requireNumberFields(
  obj: Record<string, unknown>,
  keys: readonly string[],
  path: string,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const key of keys) {
    out[key] = requireFiniteNumber(obj[key], `${path}.${key}`);
  }
  return out;
}

/** A finite number >= 0. */
export function requireNonNegative(value: unknown, path: string): number {
  const n = requireFiniteNumber(value, path);
  if (n < 0) throw new ConfigLoadError(`Expected number >= 0 at ${path}`);
  return n;
}

/** A finite number > 0. */
export function requirePositive(value: unknown, path: string): number {
  const n = requireFiniteNumber(value, path);
  if (!(n > 0)) throw new ConfigLoadError(`Expected number > 0 at ${path}`);
  return n;
}

/** A whole number >= 0. */
export function requireWholeNumber(value: unknown, path: string): number {
  const n = requireFiniteNumber(value, path);
  if (!Number.isInteger(n) || n < 0) {
    throw new ConfigLoadError(`Expected whole number >= 0 at ${path}`);
  }
  return n;
}

/** A whole number >= 1. */
export function requirePositiveInt(value: unknown, path: string): number {
  const n = requireWholeNumber(value, path);
  if (n < 1) throw new ConfigLoadError(`Expected whole number >= 1 at ${path}`);
  return n;
}

/** Optional numeric field; throws when present but not a finite number. */
export function optionalFiniteNumber(
  value: unknown,
  path: string,
): number | undefined {
  if (value === undefined) return undefined;
  return requireFiniteNumber(value, path);
}

export function requireString(value: unknown, path: string): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new ConfigLoadError(`Missing or invalid string at ${path}`);
  }
  return value;
}

export function requireArray(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) {
    throw new ConfigLoadError(`Missing or invalid array at ${path}`);
  }
  return value;
}

export function requireBoolean(value: unknown, path: string): boolean {
  if (typeof value !== "boolean") {
    throw new ConfigLoadError(`Expected boolean at ${path}`);
  }
  return value;
}

export function requireOneOf<T extends string>(
  value: unknown,
  allowed: readonly T[],
  path: string,
): T {
  if (typeof value !== "string" || !allowed.includes(value as T)) {
    throw new ConfigLoadError(
      `Invalid value at ${path} (expected one of ${allowed.join(", ")})`,
    );
  }
  return value as T;
}

/** Spec for a group of all-number JSON sections: section name → required keys. */
export type NumberSectionSpec = Record<string, readonly string[]>;

/** Parsed shape of a {@link NumberSectionSpec}. */
export type NumberSections<S extends NumberSectionSpec> = {
  [K in keyof S]: Record<S[K][number], number>;
};

/** Read nested all-number sections (`root[section][key]`); every key is required. */
export function requireNumberSections<S extends NumberSectionSpec>(
  root: Record<string, unknown>,
  spec: S,
  path: string,
): NumberSections<S> {
  const out: Record<string, Record<string, number>> = {};
  for (const [name, keys] of Object.entries(spec)) {
    const block = requireRecord(root[name], `${path}.${name}`);
    out[name] = requireNumberFields(block, keys, `${path}.${name}`);
  }
  return out as NumberSections<S>;
}

/** Every key named in a section spec (for `DATA_FIELDS.md` parity). */
export function numberSectionKeys(spec: NumberSectionSpec): string[] {
  return [...new Set(Object.values(spec).flat())].sort();
}
