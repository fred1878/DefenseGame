/**
 * Colours and board names of the night report: one accent per tone, and one
 * colour per damage source / delivery / school bucket.
 */
import type {
  NightDamageSource,
  NightDamageTakenSource,
} from "../../combat/nightTelemetry";
import type { PresentationFamily } from "../../combat/rules/damageTypes";
import type {
  NightReportDamageRow,
  NightReportTone,
} from "../../gear/nightReportView";
import { DG_THEME } from "../theme/dgTheme";

/** Nine-slice frame of every plate on the card. */
export const REPORT_FRAME = "dark";
/** Ink of a lost night's headline. */
export const LOST_TEXT = "#FCA5A5";

/** Accent colour of a report number or line. */
export const TONE_COLOR: Record<NightReportTone, string> = {
  plain: DG_THEME.textPrimary,
  gold: DG_THEME.accentGoldBright,
  good: DG_THEME.statePositive,
  bad: DG_THEME.stateNegative,
  cold: DG_THEME.schoolFrost,
};

/** Damage-tab shares: one colour per source / delivery / school bucket. */
type ShareSource =
  | NightDamageSource
  | NightDamageTakenSource
  | PresentationFamily;

export const SHARE_COLOR: Record<ShareSource, string> = {
  weapon: DG_THEME.accentGoldBright,
  spells: "#A78BFA",
  structures: "#93C5FD",
  allies: "#86EFAC",
  other: DG_THEME.textMuted,
  melee: "#F87171",
  ranged: "#FB923C",
  lingering: "#C084FC",
  physical: DG_THEME.textSecondary,
  fire: DG_THEME.schoolFire,
  frost: DG_THEME.schoolFrost,
  lightning: DG_THEME.accentGoldBright,
  water: "#60A5FA",
  shadow: "#C084FC",
  arcane: DG_THEME.schoolArcane,
};

export type ShareRow = NightReportDamageRow & { source: ShareSource };

export type ReportTab = "overview" | "damage" | "spells" | "buffs" | "field";

export const REPORT_TABS: ReadonlyArray<readonly [ReportTab, string]> = [
  ["overview", "OVERVIEW"],
  ["damage", "DAMAGE"],
  ["spells", "SPELLS"],
  ["buffs", "BUFFS"],
  ["field", "FIELD"],
];

/** What a board needs from the panel: leave the screen, or switch boards. */
export type ReportPaintCtx = {
  close(): void;
  showTab(tab: ReportTab): void;
};
