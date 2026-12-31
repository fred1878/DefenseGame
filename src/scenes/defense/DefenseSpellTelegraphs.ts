import type { SpellDefinition } from "../../content/spells";
import { tuning } from "../../tuning/gameTuning";
import { SpellBlizzardChannelFx } from "../../combat/fx/SpellBlizzardChannelFx";
import { SpellHealChannelFx } from "../../combat/fx/SpellHealChannelFx";
import { ConeOfFireIncinerateChannelFx } from "../../combat/fx/ConeOfFireIncinerateChannelFx";
import { SpellCastWindupFx } from "../../combat/fx/SpellCastWindupFx";
import { spellCastWindupArt } from "../../content/spellCastWindupArt";
import {
  destroySpellGroundAoeTelegraph,
  registerSpellGroundAoeTelegraphWorld,
  spellGroundAoePalette,
  spellNeedsGroundAoeTelegraph,
  spawnSpellGroundAoeTelegraph,
  updateSpellGroundAoeTelegraph,
} from "../../combat/fx/SpellGroundAoeTelegraph";
import { spellCastMs } from "../../content/spellTargeting";
import {
  spellBlastRadiusWu,
  spellConeRangeWu,
} from "../../combat/rules/spellRadius";
import { GroundTargetReticle } from "../../ui/hud/GroundTargetReticle";
import type { DefenseSpellDirectorHost } from "./DefenseSpellDirector";
import { fxTextureGuard } from "../../content/fxGuard";

/** Tear down the windup/channel ground telegraph, blizzard FX and heal channel FX. */
export function clearDefenseGroundCastTelegraphs(
  host: DefenseSpellDirectorHost,
): void {
  destroySpellGroundAoeTelegraph(host.groundAoeTelegraph);
  host.groundAoeTelegraph = null;
  host.blizzardChannelFx?.destroy();
  host.blizzardChannelFx = null;
  if (host.healChannelFx) {
    const healFx = host.healChannelFx;
    host.healChannelFx = null;
    healFx.fadeOut();
  }
  host.castWindupFx?.stop();
  host.castWindupFx = null;
}

export function clearDefenseLingerAoeTelegraph(
  host: DefenseSpellDirectorHost,
): void {
  destroySpellGroundAoeTelegraph(host.lingerAoeTelegraph);
  host.lingerAoeTelegraph = null;
}

/** Reticle + ground AoE telegraph (and blizzard FX) while a ground spell winds up / channels. */
export function syncDefenseGroundCastTelegraphs(
  host: DefenseSpellDirectorHost,
  def: SpellDefinition,
  phase: "windup" | "channeling",
  progress: number,
  deltaMs: number,
  defaultGroundTarget: (def: SpellDefinition) => { x: number; y: number },
): void {
  if (!spellNeedsGroundAoeTelegraph(def)) return;
  const center =
    host.spellChannelArea ?? host.groundAim ?? defaultGroundTarget(def);
  const radiusWu = host.wu(spellBlastRadiusWu(def));
  const reticleStyle = GroundTargetReticle.styleForSpellId(def.id);
  if (phase === "windup") {
    host.groundReticle.showAt(center.x, center.y, radiusWu, reticleStyle);
  } else {
    host.groundReticle.hide();
  }
  const telegraphMode = phase === "windup" ? "windup" : "channel";
  if (!host.groundAoeTelegraph) {
    host.groundAoeTelegraph = spawnSpellGroundAoeTelegraph(
      host.scene,
      center.x,
      center.y,
      radiusWu,
      spellGroundAoePalette(def),
      spellCastMs(def),
      telegraphMode,
    );
    registerSpellGroundAoeTelegraphWorld(
      host.groundAoeTelegraph,
      host.maskWorldObject,
    );
  } else {
    host.groundAoeTelegraph.zoneX = center.x;
    host.groundAoeTelegraph.zoneY = center.y;
    host.groundAoeTelegraph.zoneRadius = radiusWu;
  }
  updateSpellGroundAoeTelegraph(
    host.groundAoeTelegraph,
    deltaMs,
    telegraphMode,
    progress,
  );
  if (def.id === "blizzard" && phase === "channeling") {
    if (!host.blizzardChannelFx) {
      host.blizzardChannelFx = new SpellBlizzardChannelFx(host.scene);
      host.blizzardChannelFx.start(
        center.x,
        center.y,
        radiusWu,
        SpellBlizzardChannelFx.defaultTextureKey(),
      );
    }
  } else if (host.blizzardChannelFx) {
    host.blizzardChannelFx.stop();
  }
}

/** Start / follow / fade the heal channel FX around the caster. */
export function syncDefenseHealChannelFx(
  host: DefenseSpellDirectorHost,
  def: SpellDefinition,
  phase: "windup" | "channeling",
  px: number,
  py: number,
): void {
  if (def.id === "heal" && phase === "channeling") {
    if (!host.healChannelFx) {
      host.healChannelFx = new SpellHealChannelFx(host.scene);
      host.healChannelFx.start(px, py, host.maskWorldObject);
    } else {
      host.healChannelFx.follow(px, py);
    }
    return;
  }
  if (host.healChannelFx) {
    const healFx = host.healChannelFx;
    host.healChannelFx = null;
    healFx.fadeOut();
  }
}

/** Short impact flash of the ground AoE ring when a channeled ground spell lands. */
export function pulseDefenseImpactAoeTelegraph(
  host: DefenseSpellDirectorHost,
  def: SpellDefinition,
  x: number,
  y: number,
): void {
  const radiusWu = host.wu(spellBlastRadiusWu(def));
  const impact = spawnSpellGroundAoeTelegraph(
    host.scene,
    x,
    y,
    radiusWu,
    spellGroundAoePalette(def),
    1,
    "impact",
  );
  registerSpellGroundAoeTelegraphWorld(impact, host.maskWorldObject);
  updateSpellGroundAoeTelegraph(impact, 0, "impact", 1);
  host.delayedCall(tuning("gameplay").feel.impactTelegraphMs, () =>
    destroySpellGroundAoeTelegraph(impact),
  );
}

/** Caster flare during a windup: ice art for frost, PVFX cast sheets otherwise. */
export function syncDefenseCastWindupFx(
  host: DefenseSpellDirectorHost,
  def: SpellDefinition,
  phase: "windup" | "channeling",
  px: number,
  py: number,
): void {
  const art = spellCastWindupArt(def);
  if (!art || phase !== "windup") {
    host.castWindupFx?.stop();
    host.castWindupFx = null;
    return;
  }
  // Deferred FX may not be loaded yet (or may have failed): skip the caster
  // flare instead of throwing and crashing the run.
  if (!fxTextureGuard(host.scene, [art.texture], "DefenseSpellTelegraphs")) {
    host.castWindupFx?.stop();
    host.castWindupFx = null;
    return;
  }
  if (!host.castWindupFx) {
    host.castWindupFx = new SpellCastWindupFx(host.scene);
    host.castWindupFx.start(
      px,
      py,
      spellCastMs(def),
      art,
      host.maskWorldObject,
    );
    return;
  }
  host.castWindupFx.follow(px, py);
}

/** Manual frame incinerate cone FX during {@link cone_of_fire} channel; may outlive the cast while finishing a tail or 5→7 extension. */
export function tickDefenseConeOfFireIncinerateFx(
  host: DefenseSpellDirectorHost,
  deltaMs: number,
): void {
  const fx = host.coneOfFireIncinerateFx;
  if (!fx?.isActive()) {
    host.coneOfFireIncinerateFx = null;
    return;
  }
  fx.update(deltaMs);
  if (!fx.isActive()) host.coneOfFireIncinerateFx = null;
}

/**
 * The channel stopped (done, cancelled or the run settled): the fan on screen
 * plays out, then the FX goes.
 */
export function endDefenseConeOfFireIncinerateFx(
  host: DefenseSpellDirectorHost,
): void {
  host.coneOfFireIncinerateFx?.onChannelEnd();
  if (!host.coneOfFireIncinerateFx?.isActive()) {
    host.coneOfFireIncinerateFx = null;
  }
}

/**
 * Start the fan FX for any `channeled_cone` row and keep it on the caster.
 * The fans themselves come from the damage ticks ({@link onWaves}), so the art
 * cannot run on a beat of its own; the clock here only plays a fan out.
 */
export function syncDefenseConeOfFireIncinerateFx(
  host: DefenseSpellDirectorHost,
  def: SpellDefinition,
  phase: "windup" | "channeling",
  px: number,
  py: number,
): void {
  if (def.mechanicType !== "channeled_cone") return;
  if (phase !== "channeling") return;
  const facingRad = host.player.getFacingAngle();
  if (!host.coneOfFireIncinerateFx) {
    const fx = new ConeOfFireIncinerateChannelFx(host.scene);
    fx.start(
      px,
      py,
      facingRad,
      host.wu(spellConeRangeWu(def)),
      def.coneArcDeg ?? 90,
      host.maskWorldObject,
    );
    host.coneOfFireIncinerateFx = fx;
  } else {
    host.coneOfFireIncinerateFx.follow(px, py, facingRad);
  }
}
