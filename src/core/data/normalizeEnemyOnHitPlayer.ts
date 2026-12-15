import {
  ConfigLoadError,
  requireFiniteNumber,
  requireRecord,
} from "./configValidation";
import type { EnemyOnHitPlayerDebuff } from "../../combat/rules/playerDebuffs";

const KINDS = new Set(["grievous", "chilled", "dazed", "weakened", "silence"]);

export function parseOnHitPlayerDebuffs(
  raw: unknown,
  path: string,
): EnemyOnHitPlayerDebuff[] | undefined {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw)) {
    throw new ConfigLoadError(`Expected array at ${path}`);
  }
  const out: EnemyOnHitPlayerDebuff[] = [];
  for (let i = 0; i < raw.length; i++) {
    const row = requireRecord(raw[i], `${path}[${i}]`);
    const kind = row.kind;
    if (typeof kind !== "string" || !KINDS.has(kind)) {
      throw new ConfigLoadError(`Unknown debuff kind at ${path}[${i}].kind`);
    }
    const ms = requireFiniteNumber(row.ms, `${path}[${i}].ms`);
    switch (kind) {
      case "grievous":
        out.push({
          kind,
          ms,
          healReceivedPct: requireFiniteNumber(
            row.healReceivedPct,
            `${path}[${i}].healReceivedPct`,
          ),
        });
        break;
      case "chilled":
      case "dazed":
        out.push({
          kind,
          ms,
          slowPct: requireFiniteNumber(row.slowPct, `${path}[${i}].slowPct`),
        });
        break;
      case "weakened":
        out.push({
          kind,
          ms,
          damageDealtPct: requireFiniteNumber(
            row.damageDealtPct,
            `${path}[${i}].damageDealtPct`,
          ),
        });
        break;
      case "silence":
        out.push({ kind, ms });
        break;
      default:
        break;
    }
  }
  return out.length > 0 ? out : undefined;
}
