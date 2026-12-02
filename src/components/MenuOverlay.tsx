import React from 'react';
import {
  ArrowRight,
  Check,
  Lock,
  Play,
  RotateCcw,
  Trophy,
  Unlock,
  X,
} from 'lucide-react';
import { isEnvironmentUnlocked } from '../game/saveSystem';
import { ENVIRONMENTS, EnvironmentId, HudTelemetry, SaveData } from '../game/types';

interface MenuOverlayProps {
  telemetry: HudTelemetry;
  saveData: SaveData;
  trackSelectorOpen: boolean;
  onCloseTrackSelector: () => void;
  onSelectEnvironment: (envId: EnvironmentId, startImmediately: boolean) => void;
  onStartRace: () => void;
  onInstantRestart: () => void;
  onResume: () => void;
  onReturnToMenu: () => void;
  onToggleUnlockAll: () => void;
}

function formatTime(sec: number): string {
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${mins}:${rem < 10 ? '0' : ''}${rem.toFixed(1)}`;
}

export const MenuOverlay: React.FC<MenuOverlayProps> = ({
  telemetry,
  saveData,
  trackSelectorOpen,
  onCloseTrackSelector,
  onSelectEnvironment,
  onStartRace,
  onInstantRestart,
  onResume,
  onReturnToMenu,
  onToggleUnlockAll,
}) => {
  const activeMeta = ENVIRONMENTS.find((e) => e.id === telemetry.envId) ?? ENVIRONMENTS[0];
  const nextEnvIndex = ENVIRONMENTS.findIndex((e) => e.id === telemetry.envId) + 1;
  const nextMeta = nextEnvIndex < ENVIRONMENTS.length ? ENVIRONMENTS[nextEnvIndex] : null;
  const newlyUnlockedMeta = telemetry.newlyUnlockedEnv
    ? ENVIRONMENTS.find((e) => e.id === telemetry.newlyUnlockedEnv)
    : null;

  // 1. TRACK SELECTOR MODAL (Can be opened anytime from Top-Right button)
  if (trackSelectorOpen) {
    return (
      <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#050810]/72">
        <div className="w-full max-w-3xl rounded-2xl bg-[#0b101b]/96 border border-white/14 p-6 shadow-2xl">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-white/10">
            <div>
              <h2 className="font-display font-bold text-2xl tracking-wide text-white">
                Select Environment
              </h2>
              <p className="text-sm text-slate-400 mt-0.5">
                Progressively unlock tracks by finishing courses or switch to Free Play anytime.
              </p>
            </div>
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={onToggleUnlockAll}
                className={`px-3 py-2 rounded-lg text-xs font-medium border flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                  saveData.settings.unlockAllOverride
                    ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                    : 'bg-white/5 border-white/14 text-slate-300 hover:text-white'
                }`}
              >
                <Unlock className="w-3.5 h-3.5" />
                <span>{saveData.settings.unlockAllOverride ? 'Free Play: All Open' : 'Unlock All Tracks'}</span>
              </button>
              <button
                type="button"
                onClick={onCloseTrackSelector}
                aria-label="Close selector"
                className="w-9 h-9 rounded-lg bg-white/5 hover:bg-white/12 border border-white/12 flex items-center justify-center text-slate-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 mt-5">
            {ENVIRONMENTS.map((env) => {
              const unlocked = isEnvironmentUnlocked(saveData, env.id);
              const completed = saveData.completedEnvironments.includes(env.id);
              const selected = telemetry.envId === env.id;
              const bestScore = saveData.highScores[env.id] ?? 0;

              return (
                <button
                  key={env.id}
                  type="button"
                  disabled={!unlocked}
                  onClick={() => {
                    onSelectEnvironment(env.id, true);
                    onCloseTrackSelector();
                  }}
                  className={`text-left rounded-xl p-4 border transition-all ${
                    !unlocked
                      ? 'bg-[#0d1320]/60 border-white/8 opacity-65 cursor-not-allowed'
                      : selected
                      ? 'bg-[#121d31] border-cyan-400 shadow-md cursor-pointer'
                      : 'bg-[#0e1524] border-white/12 hover:border-white/30 hover:bg-[#141e33] cursor-pointer'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-display font-bold text-lg text-white leading-snug">
                        {env.name}
                      </div>
                      <div className="text-xs text-slate-400 mt-0.5 flex items-center gap-1.5">
                        <span>{env.subtitle}</span>
                        <span aria-hidden="true">·</span>
                        <span>{env.difficultyLabel}</span>
                      </div>
                    </div>
                    <span
                      className="w-3 h-3 rounded-full mt-1.5 shrink-0"
                      style={{ backgroundColor: unlocked ? env.accentHex : '#475569' }}
                    />
                  </div>

                  <div className="mt-4 pt-3 border-t border-white/10 flex items-center justify-between text-xs">
                    {unlocked ? (
                      <>
                        <span className="font-telemetry text-slate-300">
                          Best: {bestScore.toLocaleString()}
                        </span>
                        <span className="text-cyan-300 font-medium flex items-center gap-1">
                          {completed ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              <span>Cleared</span>
                            </>
                          ) : (
                            <span>Launch Track</span>
                          )}
                        </span>
                      </>
                    ) : (
                      <span className="text-slate-400 flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 shrink-0" />
                        <span>{env.unlockRequirementText}</span>
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // 2. MAIN MENU OVERLAY (Live 3D scene visible behind)
  if (telemetry.phase === 'menu') {
    return (
      <div className="fixed inset-0 z-20 flex flex-col justify-between p-5 sm:p-8 pointer-events-none">
        {/* Top Title Lockup */}
        <div className="max-w-xl pointer-events-auto">
          <div className="text-xs font-medium tracking-widest text-cyan-300 uppercase">
            3D Destruction Physics Racer
          </div>
          <h1 className="font-display font-bold text-4xl sm:text-6xl tracking-tight text-white mt-1 leading-none">
            SHATTER RUSH 3D
          </h1>
          <p className="text-sm sm:text-base text-slate-200/90 mt-2.5 max-w-md leading-relaxed">
            Surge past 160 KM/H to shatter tempered glass walls, trigger barrel shockwaves, and balance across suspended steel bridges.
          </p>
        </div>

        {/* Bottom Docked Track Picker & Primary Play CTA (keeps central 3D sphere unobstructed!) */}
        <div className="pointer-events-auto w-full max-w-5xl mx-auto rounded-2xl bg-[#090d16]/90 border border-white/14 p-4 sm:p-5 shadow-2xl">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3.5">
            <div className="flex items-center gap-2 text-xs text-slate-300">
              <span className="font-semibold text-white">Select Track</span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span>Steer: A / D or Touch Drag</span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span>Turbo: Space / W / Boost Button</span>
            </div>
            <button
              type="button"
              onClick={onToggleUnlockAll}
              className="text-xs text-cyan-300 hover:text-cyan-200 font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <Unlock className="w-3.5 h-3.5" />
              <span>{saveData.settings.unlockAllOverride ? 'Free Play Enabled' : 'Unlock All Tracks'}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            {ENVIRONMENTS.map((env) => {
              const unlocked = isEnvironmentUnlocked(saveData, env.id);
              const selected = telemetry.envId === env.id;
              const best = saveData.highScores[env.id] ?? 0;

              return (
                <button
                  key={env.id}
                  type="button"
                  disabled={!unlocked}
                  onClick={() => onSelectEnvironment(env.id, false)}
                  className={`text-left rounded-xl px-3.5 py-3 border transition-all ${
                    !unlocked
                      ? 'bg-[#0c111d]/70 border-white/8 opacity-55 cursor-not-allowed'
                      : selected
                      ? 'bg-[#132036] border-cyan-400 cursor-pointer'
                      : 'bg-[#0e1523] border-white/10 hover:border-white/25 cursor-pointer'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display font-bold text-sm sm:text-base text-white truncate">
                      {env.name}
                    </span>
                    {!unlocked ? (
                      <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    ) : (
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: env.accentHex }}
                      />
                    )}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                    {unlocked ? env.subtitle : env.unlockRequirementText}
                  </div>
                  <div className="mt-2 font-telemetry text-xs text-slate-300">
                    {best > 0 ? `Best ${best.toLocaleString()}` : env.courseLength > 0 ? `${env.courseLength}m` : 'Infinite'}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-4 pt-3.5 border-t border-white/10">
            <div className="text-sm text-slate-300">
              <span className="font-semibold text-white">{activeMeta.name}</span>
              <span className="mx-2 text-slate-500">·</span>
              <span>{activeMeta.subtitle}</span>
              {activeMeta.courseLength > 0 && (
                <>
                  <span className="mx-2 text-slate-500">·</span>
                  <span className="font-telemetry">{activeMeta.courseLength}m</span>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={onStartRace}
              className="px-7 py-3 rounded-xl bg-cyan-400 hover:bg-cyan-300 active:scale-[0.98] text-slate-950 font-display font-bold text-base tracking-wider flex items-center gap-2 shadow-lg transition-all whitespace-nowrap cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>START RACE</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 3. PAUSED OVERLAY
  if (telemetry.phase === 'paused') {
    return (
      <div className="fixed inset-0 z-20 flex items-center justify-center p-4 bg-[#050810]/68">
        <div className="w-full max-w-sm rounded-2xl bg-[#0b101b]/96 border border-white/14 p-6 text-center shadow-2xl">
          <h2 className="font-display font-bold text-3xl text-white tracking-wide">PAUSED</h2>
          <p className="text-sm text-slate-400 mt-1">
            {activeMeta.name} · {telemetry.distanceM}m
          </p>

          <div className="mt-6 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={onResume}
              className="w-full py-3 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-display font-bold text-base tracking-wider flex items-center justify-center gap-2 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>RESUME</span>
            </button>
            <button
              type="button"
              onClick={onInstantRestart}
              className="w-full py-2.5 rounded-xl bg-white/8 hover:bg-white/14 border border-white/12 text-white font-medium text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Restart Track</span>
            </button>
            <button
              type="button"
              onClick={onReturnToMenu}
              className="w-full py-2.5 rounded-xl bg-transparent hover:bg-white/6 text-slate-300 text-sm font-medium cursor-pointer"
            >
              Back to Main Menu
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 4. FINISHED OR WRECKED OVERLAY
  if (telemetry.phase === 'finished' || telemetry.phase === 'wrecked') {
    const isWin = telemetry.phase === 'finished';
    const failTitle =
      telemetry.failReason === 'hammer'
        ? 'KNOCKED BY HAMMER'
        : telemetry.failReason === 'pillar'
        ? 'CRUSHED BY PISTON'
        : 'OFF THE BRIDGE';

    return (
      <div className="fixed inset-0 z-20 flex items-center justify-center p-4 bg-[#050810]/68">
        <div className="w-full max-w-md rounded-2xl bg-[#0b101b]/96 border border-white/15 p-6 shadow-2xl">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div
                className={`text-xs font-semibold tracking-wider uppercase ${
                  isWin ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {isWin ? 'Track Completed' : activeMeta.name}
              </div>
              <h2 className="font-display font-bold text-3xl text-white mt-0.5 tracking-tight">
                {isWin ? 'FINISH LINE SHATTERED' : failTitle}
              </h2>
            </div>
            {telemetry.isNewBest && (
              <div className="flex items-center gap-1 text-amber-300 text-xs font-semibold whitespace-nowrap mt-1">
                <Trophy className="w-4 h-4" />
                <span>New Best</span>
              </div>
            )}
          </div>

          {newlyUnlockedMeta && (
            <div className="mt-4 rounded-xl bg-cyan-500/14 border border-cyan-400/35 px-4 py-2.5 text-sm text-cyan-200 flex items-center justify-between gap-2">
              <span>Unlocked: <strong className="text-white">{newlyUnlockedMeta.name}</strong></span>
              <Unlock className="w-4 h-4 text-cyan-300 shrink-0" />
            </div>
          )}

          {/* Quantitative Run Telemetry Grid */}
          <div className="grid grid-cols-2 gap-3 mt-5">
            <div className="rounded-xl bg-white/5 border border-white/8 p-3.5">
              <div className="text-xs text-slate-400">Final Score</div>
              <div className="font-telemetry font-bold text-2xl text-white mt-0.5">
                {telemetry.score.toLocaleString()}
              </div>
            </div>
            <div className="rounded-xl bg-white/5 border border-white/8 p-3.5">
              <div className="text-xs text-slate-400">Top Speed</div>
              <div className="font-telemetry font-bold text-2xl text-cyan-300 mt-0.5">
                {telemetry.topSpeedKmh} <span className="text-xs text-slate-400">KM/H</span>
              </div>
            </div>
            <div className="rounded-xl bg-white/5 border border-white/8 p-3.5">
              <div className="text-xs text-slate-400">Obstacles Shattered</div>
              <div className="font-telemetry font-bold text-xl text-amber-300 mt-0.5">
                {telemetry.shatteredCount}
              </div>
            </div>
            <div className="rounded-xl bg-white/5 border border-white/8 p-3.5">
              <div className="text-xs text-slate-400">
                {telemetry.courseLengthM > 0 ? 'Time' : 'Distance'}
              </div>
              <div className="font-telemetry font-bold text-xl text-slate-100 mt-0.5">
                {telemetry.courseLengthM > 0
                  ? formatTime(telemetry.elapsedSec)
                  : `${telemetry.distanceM.toLocaleString()}m`}
              </div>
            </div>
          </div>

          <div className="mt-6 flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={onInstantRestart}
              className="flex-1 py-3 px-4 rounded-xl bg-cyan-400 hover:bg-cyan-300 active:scale-[0.98] text-slate-950 font-display font-bold text-sm tracking-wider flex items-center justify-center gap-2 transition-all whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>RACE AGAIN (R)</span>
            </button>

            {isWin && nextMeta && isEnvironmentUnlocked(saveData, nextMeta.id) ? (
              <button
                type="button"
                onClick={() => onSelectEnvironment(nextMeta.id, true)}
                className="flex-1 py-3 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-display font-bold text-sm tracking-wider flex items-center justify-center gap-1.5 transition-all whitespace-nowrap cursor-pointer"
              >
                <span>{nextMeta.name}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onReturnToMenu}
                className="flex-1 py-3 px-4 rounded-xl bg-white/8 hover:bg-white/14 border border-white/12 text-white font-medium text-sm transition-colors whitespace-nowrap cursor-pointer"
              >
                Main Menu
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return null;
};
