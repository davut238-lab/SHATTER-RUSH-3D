import { ENVIRONMENTS, EnvironmentId, SaveData } from './types';

export const SAVE_STORAGE_KEY = 'SHATTER_RUSH_3D_SAVE';

export function createDefaultSaveData(): SaveData {
  return {
    unlockedEnvironments: ['sky_bridge'],
    completedEnvironments: [],
    highScores: {
      sky_bridge: 0,
      cyber_city: 0,
      lava_canyon: 0,
      endless: 0,
    },
    bestDistances: {
      sky_bridge: 0,
      cyber_city: 0,
      lava_canyon: 0,
      endless: 0,
    },
    settings: {
      audioEnabled: true,
      unlockAllOverride: false,
    },
  };
}

export function loadSaveData(): SaveData {
  const defaults = createDefaultSaveData();
  try {
    const raw = window.localStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<SaveData>;

    const unlocked = Array.isArray(parsed.unlockedEnvironments)
      ? Array.from(new Set<EnvironmentId>(['sky_bridge', ...parsed.unlockedEnvironments]))
      : defaults.unlockedEnvironments;

    const completed = Array.isArray(parsed.completedEnvironments)
      ? Array.from(new Set<EnvironmentId>(parsed.completedEnvironments))
      : defaults.completedEnvironments;

    return {
      unlockedEnvironments: unlocked,
      completedEnvironments: completed,
      highScores: {
        ...defaults.highScores,
        ...(parsed.highScores ?? {}),
      },
      bestDistances: {
        ...defaults.bestDistances,
        ...(parsed.bestDistances ?? {}),
      },
      settings: {
        audioEnabled:
          typeof parsed.settings?.audioEnabled === 'boolean'
            ? parsed.settings.audioEnabled
            : defaults.settings.audioEnabled,
        unlockAllOverride:
          typeof parsed.settings?.unlockAllOverride === 'boolean'
            ? parsed.settings.unlockAllOverride
            : defaults.settings.unlockAllOverride,
      },
    };
  } catch {
    return defaults;
  }
}

export function persistSaveData(data: SaveData): void {
  try {
    window.localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota or private-mode errors safely.
  }
}

export function isEnvironmentUnlocked(save: SaveData, envId: EnvironmentId): boolean {
  if (save.settings.unlockAllOverride) return true;
  return save.unlockedEnvironments.includes(envId);
}

export function recordRunResult(
  save: SaveData,
  envId: EnvironmentId,
  score: number,
  distanceM: number,
  finished: boolean
): {
  updated: SaveData;
  isNewBest: boolean;
  newlyUnlockedEnv: EnvironmentId | null;
} {
  const prevBest = save.highScores[envId] ?? 0;
  const isNewBest = score > prevBest && score > 0;

  const updated: SaveData = {
    unlockedEnvironments: [...save.unlockedEnvironments],
    completedEnvironments: [...save.completedEnvironments],
    highScores: {
      ...save.highScores,
      [envId]: Math.max(prevBest, Math.round(score)),
    },
    bestDistances: {
      ...save.bestDistances,
      [envId]: Math.max(save.bestDistances[envId] ?? 0, Math.round(distanceM)),
    },
    settings: { ...save.settings },
  };

  if (finished && !updated.completedEnvironments.includes(envId)) {
    updated.completedEnvironments.push(envId);
  }

  let newlyUnlockedEnv: EnvironmentId | null = null;

  for (const meta of ENVIRONMENTS) {
    if (updated.unlockedEnvironments.includes(meta.id)) continue;
    const completedPrereq =
      meta.prerequisiteEnv && updated.completedEnvironments.includes(meta.prerequisiteEnv);
    const metScore = score >= meta.unlockScoreThreshold && meta.unlockScoreThreshold > 0;
    if (completedPrereq || metScore) {
      updated.unlockedEnvironments.push(meta.id);
      if (!newlyUnlockedEnv) {
        newlyUnlockedEnv = meta.id;
      }
    }
  }

  persistSaveData(updated);
  return { updated, isNewBest, newlyUnlockedEnv };
}
