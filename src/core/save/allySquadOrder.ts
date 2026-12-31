/** Squad-wide contract-ally orders. Missing or unknown values read as Follow. */
export const ALLY_SQUAD_ORDERS = [
  "follow",
  "hold",
  "charge",
  "regroup",
] as const;

export type AllySquadOrder = (typeof ALLY_SQUAD_ORDERS)[number];

export const DEFAULT_ALLY_SQUAD_ORDER: AllySquadOrder = "follow";

const ORDER_SET: ReadonlySet<string> = new Set(ALLY_SQUAD_ORDERS);

/** Player-facing HUD labels, short enough for a phone button. */
export const ALLY_SQUAD_ORDER_LABEL: Record<AllySquadOrder, string> = {
  follow: "FOLLOW",
  hold: "HOLD",
  charge: "CHARGE",
  regroup: "BACK",
};

/** True when `raw` is one of the four squad orders. */
export function isAllySquadOrder(raw: unknown): raw is AllySquadOrder {
  return typeof raw === "string" && ORDER_SET.has(raw);
}

/** Saved or live order; anything else falls back to Follow. */
export function normalizeAllySquadOrder(raw: unknown): AllySquadOrder {
  return isAllySquadOrder(raw) ? raw : DEFAULT_ALLY_SQUAD_ORDER;
}

/** Next order in the one-tap cycle: Follow → Hold → Charge → Back → Follow. */
export function nextAllySquadOrder(order: AllySquadOrder): AllySquadOrder {
  const index = ALLY_SQUAD_ORDERS.indexOf(order);
  return ALLY_SQUAD_ORDERS[(index + 1) % ALLY_SQUAD_ORDERS.length]!;
}

/**
 * Write the chosen order onto a save. Follow is the default, so it is omitted
 * and old saves keep loading without the field.
 */
export function writeAllySquadOrder(
  save: { allySquadOrder?: AllySquadOrder },
  order: AllySquadOrder,
): void {
  if (order === DEFAULT_ALLY_SQUAD_ORDER) {
    delete save.allySquadOrder;
    return;
  }
  save.allySquadOrder = order;
}

/** Advance the save to the next order and return it. */
export function cycleAllySquadOrderOnSave(save: {
  allySquadOrder?: AllySquadOrder;
}): AllySquadOrder {
  const next = nextAllySquadOrder(normalizeAllySquadOrder(save.allySquadOrder));
  writeAllySquadOrder(save, next);
  return next;
}
