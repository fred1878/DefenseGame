import { applyDamage } from "../../combat/rules/DamageSystem";
import { dotDamageHit } from "../../combat/rules/enemySpellStatus";
import { updateSpellGroundAoeTelegraph } from "../../combat/fx/SpellGroundAoeTelegraph";
import { tickSpellGroundZones } from "../../combat/rules/spellGroundZone";
import { tickDefenseConeOfFireIncinerateFx } from "./DefenseSpellTelegraphs";
import { burnStatusFxPackLoaded } from "../../content/burnStatusFxAssets";
import type { DefenseSpellDirectorHost } from "./DefenseSpellDirector";
import { tickDefenseTotems } from "./DefenseSpellResolve";
import { solidBlocks } from "./DefenseEnemyTargets";

type SpellWorldDirector = {
  clearLingerAoeTelegraph(): void;
  tickIceWalls(): void;
};

/** Per-frame spell world state: enemy statuses, ground zones, linger telegraph, ice walls. */
export function tickDefenseSpellWorld(
  host: DefenseSpellDirectorHost,
  director: SpellWorldDirector,
  delta: number,
): void {
  host.enemySpellStatus.tick(
    delta,
    (enemyId, amount, damageType, source, cause) => {
      const e = host.targeting.getEnemyById(enemyId);
      if (e?.damageable.alive) {
        applyDamage(
          e.damageable,
          dotDamageHit(amount, damageType, source, cause ?? "spell"),
        );
      }
    },
  );
  for (const e of host.enemies) {
    e.statusSpeedMul = host.enemySpellStatus.moveSpeedMultiplier(e.id);
    // Curse: the enemy takes more from every source while it holds.
    e.damageable.damageTakenMult = host.enemySpellStatus.curseDamageTakenMult(
      e.id,
    );
  }
  host.enemyIceRootFx.tick(
    host.enemies,
    host.enemySpellStatus,
    host.maskWorldObject,
  );
  host.enemyBrittleFx.tick(
    host.enemies,
    host.enemySpellStatus,
    host.maskWorldObject,
  );
  host.enemyCurseFx.tick(
    host.enemies,
    host.enemySpellStatus,
    host.maskWorldObject,
  );
  host.enemyIceStunFx.tick(
    host.enemies,
    host.enemySpellStatus,
    host.maskWorldObject,
  );
  if (burnStatusFxPackLoaded(host.scene)) {
    host.enemyBurnFx.tick(
      host.enemies,
      host.enemySpellStatus,
      host.maskWorldObject,
    );
  }
  host.spellGroundZones = tickSpellGroundZones(
    host.scene,
    host.spellGroundZones,
    host.timeNow(),
    delta,
    host.enemyTargets(),
    host.enemySpellStatus,
    (x0, y0, x1, y1) => solidBlocks(host.sightGrid?.(), x0, y0, x1, y1),
  );
  const hasActiveLingerGroundZone = host.spellGroundZones.some(
    (z) => (z.lingerDotDps ?? 0) > 0,
  );
  if (host.lingerAoeTelegraph && !hasActiveLingerGroundZone) {
    director.clearLingerAoeTelegraph();
  } else if (host.lingerAoeTelegraph) {
    updateSpellGroundAoeTelegraph(host.lingerAoeTelegraph, delta, "channel", 1);
  }
  director.tickIceWalls();
  tickDefenseTotems(host);
  tickDefenseConeOfFireIncinerateFx(host, delta);
}
