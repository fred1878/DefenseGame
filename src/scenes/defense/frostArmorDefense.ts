import { applySpellBlastAt } from "../../combat/rules/SpellEffects";
import { playFrostNovaBurstFx } from "../../combat/fx/FrostNovaFx";
import { spellBlastRadiusWu } from "../../combat/rules/spellRadius";
import { spellById } from "../../content/spells";
import { syncFrostArmorPlayerFx } from "../../combat/fx/frostArmorPlayerFx";
import { frostArmorShellActive } from "../../combat/rules/frostArmor";
import {
  pullFrostArmorRunFields,
  resetFrostArmorRuntime,
  setFrostArmorClock,
  setFrostArmorShatterHandler,
  syncFrostArmorFromRun,
} from "../../combat/rules/frostArmorRuntime";
import type { DefenseRunState } from "./DefenseRunState";
import type { DefenseSpellDirectorHost } from "./DefenseSpellDirector";
import { solidBlocks } from "./DefenseEnemyTargets";

const FROST_ARMOR_SPELL_ID = "frost_armor";

/** Mirror run shell state into the gear hit hook and register shatter resolution. */
export function wireFrostArmorDefense(
  run: DefenseRunState,
  shatterHost: DefenseSpellDirectorHost,
): void {
  setFrostArmorShatterHandler(() => {
    const def = spellById(FROST_ARMOR_SPELL_ID);
    if (!def) return;
    run.frostArmorShellFx?.stop();
    run.frostArmorShellFx = null;
    syncFrostArmorPlayerFx(shatterHost.player, false, 0);
    run.frostArmorEndsAt = 0;
    run.frostArmorChargesLeft = 0;
    run.frostArmorAbsorbPerCharge = 0;
    const px = shatterHost.player.sprite.x;
    const py = shatterHost.player.sprite.y;
    applySpellBlastAt(
      shatterHost.scene,
      px,
      py,
      def,
      shatterHost.enemyTargets(),
      1,
      shatterHost.enemySpellStatus,
      undefined,
      // The shatter is centred on the player: a wall blocks it.
      (x0, y0, x1, y1) =>
        solidBlocks(shatterHost.sightGrid?.(), x0, y0, x1, y1),
    );
    const blastRadiusPx = shatterHost.wu(spellBlastRadiusWu(def));
    playFrostNovaBurstFx(
      shatterHost.scene,
      px,
      py,
      blastRadiusPx,
      shatterHost.maskWorldObject,
    );
    shatterHost.filterDeadEnemies();
  });
  syncFrostArmorFromRun({
    endsAt: run.frostArmorEndsAt,
    chargesLeft: run.frostArmorChargesLeft,
    absorbPerCharge: run.frostArmorAbsorbPerCharge,
  });
}

export function syncFrostArmorDefenseClock(
  run: DefenseRunState,
  nowMs: number,
): void {
  setFrostArmorClock(nowMs);
  pullFrostArmorRunFields(run);
  if (
    run.frostArmorEndsAt > 0 &&
    nowMs >= run.frostArmorEndsAt &&
    run.frostArmorChargesLeft > 0
  ) {
    run.frostArmorEndsAt = 0;
    run.frostArmorChargesLeft = 0;
    run.frostArmorAbsorbPerCharge = 0;
    syncFrostArmorFromRun({
      endsAt: 0,
      chargesLeft: 0,
      absorbPerCharge: 0,
    });
  }
  const shellUp = frostArmorShellActive(
    run.frostArmorEndsAt,
    run.frostArmorChargesLeft,
    nowMs,
  );
  if (shellUp && run.player) {
    const px = run.player.sprite.x;
    const py = run.player.sprite.y;
    if (run.frostArmorShellFx) run.frostArmorShellFx.follow(px, py);
    syncFrostArmorPlayerFx(run.player, true, nowMs);
  } else {
    run.frostArmorShellFx?.stop();
    run.frostArmorShellFx = null;
    syncFrostArmorPlayerFx(run.player, false, nowMs);
  }
}

export function clearFrostArmorDefense(): void {
  setFrostArmorShatterHandler(null);
  resetFrostArmorRuntime();
}
