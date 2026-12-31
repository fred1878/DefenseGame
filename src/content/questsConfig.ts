import type { QuestsConfig } from "../core/data/normalizeQuests";

let current: QuestsConfig | null = null;

/**
 * Boot (and tests) install the validated `quests.json`. Same module-store
 * pattern as the day-activity config.
 */
export function setQuestsConfig(config: QuestsConfig | null): void {
  current = config;
}

export function getQuestsConfig(): QuestsConfig {
  if (!current) {
    throw new Error("quests config not loaded (call setQuestsConfig)");
  }
  return current;
}
