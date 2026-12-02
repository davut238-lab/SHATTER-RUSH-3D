export type EnvironmentId = 'sky_bridge' | 'cyber_city' | 'lava_canyon' | 'endless';

export type VisualBiomeId = 'sky_bridge' | 'cyber_city' | 'lava_canyon';

export type GamePhase = 'menu' | 'playing' | 'paused' | 'finished' | 'wrecked';

export type FailReason = 'fell' | 'hammer' | 'pillar' | null;

export interface EnvironmentMeta {
  id: EnvironmentId;
  name: string;
  subtitle: string;
  biome: VisualBiomeId;
  accentHex: string;
  secondaryHex: string;
  courseLength: number; // meters (0 = infinite for endless)
  unlockRequirementText: string;
  unlockScoreThreshold: number;
  prerequisiteEnv?: EnvironmentId;
  difficultyLabel: string;
}

export const ENVIRONMENTS: EnvironmentMeta[] = [
  {
    id: 'sky_bridge',
    name: 'Sky Bridge',
    subtitle: 'Daylight Clouds',
    biome: 'sky_bridge',
    accentHex: '#06b6d4',
    secondaryHex: '#f59e0b',
    courseLength: 1650,
    unlockRequirementText: 'Unlocked',
    unlockScoreThreshold: 0,
    difficultyLabel: 'Standard',
  },
  {
    id: 'cyber_city',
    name: 'Neon Cyber City',
    subtitle: 'Midnight Rain & Glow',
    biome: 'cyber_city',
    accentHex: '#ec4899',
    secondaryHex: '#06b6d4',
    courseLength: 1950,
    unlockRequirementText: 'Finish Sky Bridge or score 2,000',
    unlockScoreThreshold: 2000,
    prerequisiteEnv: 'sky_bridge',
    difficultyLabel: 'High Velocity',
  },
  {
    id: 'lava_canyon',
    name: 'Lava Canyon',
    subtitle: 'Volcanic Inferno',
    biome: 'lava_canyon',
    accentHex: '#f97316',
    secondaryHex: '#ef4444',
    courseLength: 2250,
    unlockRequirementText: 'Finish Cyber City or score 4,000',
    unlockScoreThreshold: 4000,
    prerequisiteEnv: 'cyber_city',
    difficultyLabel: 'Extreme',
  },
  {
    id: 'endless',
    name: 'Endless Rush',
    subtitle: 'Infinite Sector Gauntlet',
    biome: 'cyber_city',
    accentHex: '#38bdf8',
    secondaryHex: '#f59e0b',
    courseLength: 0,
    unlockRequirementText: 'Finish Lava Canyon or score 5,500',
    unlockScoreThreshold: 5500,
    prerequisiteEnv: 'lava_canyon',
    difficultyLabel: 'Endless',
  },
];

export interface SaveData {
  unlockedEnvironments: EnvironmentId[];
  completedEnvironments: EnvironmentId[];
  highScores: Record<EnvironmentId, number>;
  bestDistances: Record<EnvironmentId, number>;
  settings: {
    audioEnabled: boolean;
    unlockAllOverride: boolean;
  };
}

export interface ImpactCallout {
  id: number;
  label: string;
  points?: string;
  tone: 'cyan' | 'amber' | 'red' | 'emerald';
}

export interface HudTelemetry {
  phase: GamePhase;
  envId: EnvironmentId;
  speedKmh: number;
  topSpeedKmh: number;
  turboCharge: number; // 0 to 100
  isBoosting: boolean;
  canShatter: boolean;
  score: number;
  combo: number;
  shatteredCount: number;
  distanceM: number;
  courseLengthM: number;
  elapsedSec: number;
  isAirborne: boolean;
  failReason: FailReason;
  newlyUnlockedEnv: EnvironmentId | null;
  isNewBest: boolean;
  endlessBiomeIndex: number;
}
