import type { PlayerDirection } from "./assets";

/**
 * Per-ally 8-direction sheets. Empty until the follow-up art lands: spawn still
 * uses the combat template texture, and `faceContractAlly` keeps the left/right
 * flip. Adding a row here (plus loader assets) is the swap.
 */
export type ContractAllySpriteSheet = {
  allyId: string;
  /** Texture key prefix; octant files are `${textureKey}_${dir}`. */
  textureKey: string;
  displaySize: number;
};

const OCTANT_FROM_EAST: readonly PlayerDirection[] = [
  "e",
  "se",
  "s",
  "sw",
  "w",
  "nw",
  "n",
  "ne",
];

/** Sheet for a contract ally, or undefined while placeholder enemy art is used. */
export function contractAllySpriteSheet(
  allyId: string,
  sheets: readonly ContractAllySpriteSheet[] = [],
): ContractAllySpriteSheet | undefined {
  return sheets.find((sheet) => sheet.allyId === allyId);
}

/**
 * Spawn texture: a registered 8-dir sheet's south frame, else the combat
 * template key the ally already uses.
 */
export function contractAllySpawnTexture(
  allyId: string,
  fallbackTextureKey: string,
  sheets: readonly ContractAllySpriteSheet[] = [],
): string {
  const sheet = contractAllySpriteSheet(allyId, sheets);
  return sheet ? `${sheet.textureKey}_s` : fallbackTextureKey;
}

/** Field size for a contract ally sprite. */
export function contractAllyDisplaySize(
  allyId: string,
  fallback: number,
  sheets: readonly ContractAllySpriteSheet[] = [],
): number {
  return contractAllySpriteSheet(allyId, sheets)?.displaySize ?? fallback;
}

/** Map a facing angle (radians, 0 = east) onto an 8-dir octant. */
export function contractAllyOctant(facingRad: number): PlayerDirection {
  const turn = ((facingRad % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const index = Math.round(turn / (Math.PI / 4)) % 8;
  return OCTANT_FROM_EAST[index]!;
}

/** Texture key for a registered sheet at this facing; undefined if none. */
export function contractAllyFacingTexture(
  allyId: string,
  facingRad: number,
  sheets: readonly ContractAllySpriteSheet[] = [],
): string | undefined {
  const sheet = contractAllySpriteSheet(allyId, sheets);
  if (!sheet) return undefined;
  return `${sheet.textureKey}_${contractAllyOctant(facingRad)}`;
}
