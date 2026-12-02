import React from 'react';
import { Flame, Map, Pause, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { ENVIRONMENTS, HudTelemetry, ImpactCallout } from '../game/types';

interface HudOverlayProps {
  telemetry: HudTelemetry;
  callouts: ImpactCallout[];
  audioEnabled: boolean;
  onToggleAudio: () => void;
  onInstantRestart: () => void;
  onOpenTrackSelector: () => void;
  onPause: () => void;
  onBoostChange: (active: boolean) => void;
}

const TURBO_SEGMENTS = 10;

export const HudOverlay: React.FC<HudOverlayProps> = ({
  telemetry,
  callouts,
  audioEnabled,
  onToggleAudio,
  onInstantRestart,
  onOpenTrackSelector,
  onPause,
  onBoostChange,
}) => {
  const currentMeta = ENVIRONMENTS.find((e) => e.id === telemetry.envId) ?? ENVIRONMENTS[0];
  const filledSegments = Math.round((telemetry.turboCharge / 100) * TURBO_SEGMENTS);
  const progressPct =
    telemetry.courseLengthM > 0
      ? Math.min(100, Math.round((telemetry.distanceM / telemetry.courseLengthM) * 100))
      : 100;

  const speedColorClass = telemetry.isBoosting
    ? 'text-amber-300'
    : telemetry.canShatter
    ? 'text-cyan-300'
    : 'text-slate-100';

  const isPlaying = telemetry.phase === 'playing';

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-4 sm:p-5">
      {/* TOP BAR: Left Telemetry + Right Instant Actions */}
      <div className="flex items-start justify-between gap-4">
        {/* TOP-LEFT: Digital Speedometer, Turbo Charge Segments & Score */}
        <div
          className={`pointer-events-auto transition-opacity duration-200 ${
            isPlaying ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          <div className="rounded-xl bg-[#090d16]/86 border border-white/12 px-4 py-3 shadow-lg min-w-[230px] sm:min-w-[270px]">
            {/* Speed Readout */}
            <div className="flex items-baseline justify-between gap-3">
              <div className="flex items-baseline gap-1.5">
                <span
                  className={`font-display font-bold text-4xl sm:text-5xl leading-none tracking-tight font-telemetry transition-colors duration-150 ${speedColorClass}`}
                >
                  {telemetry.speedKmh}
                </span>
                <span className="font-display text-xs sm:text-sm font-semibold tracking-wider text-slate-400">
                  KM/H
                </span>
              </div>
              <span
                className={`text-[11px] font-semibold tracking-wide whitespace-nowrap ${
                  telemetry.isBoosting
                    ? 'text-amber-300'
                    : telemetry.canShatter
                    ? 'text-cyan-300'
                    : 'text-slate-400'
                }`}
              >
                {telemetry.isBoosting
                  ? 'TURBO ACTIVE'
                  : telemetry.canShatter
                  ? 'SHATTER READY'
                  : '160+ TO SHATTER'}
              </span>
            </div>

            {/* Segmented Turbo Charge Bar */}
            <div className="mt-2.5 flex items-center gap-1" aria-label={`Turbo charge ${telemetry.turboCharge}%`}>
              {Array.from({ length: TURBO_SEGMENTS }).map((_, idx) => {
                const active = idx < filledSegments;
                return (
                  <div
                    key={idx}
                    className={`h-2 flex-1 rounded-[2px] transition-colors duration-100 ${
                      active
                        ? telemetry.isBoosting
                          ? 'bg-amber-400'
                          : idx >= 7
                          ? 'bg-cyan-300'
                          : 'bg-cyan-500'
                        : 'bg-white/10'
                    }`}
                  />
                );
              })}
            </div>

            {/* Score, Combo & Distance Telemetry */}
            <div className="mt-2.5 pt-2 border-t border-white/10 flex items-center justify-between gap-4 text-xs">
              <div>
                <div className="text-slate-400 text-[11px]">Score</div>
                <div className="font-telemetry font-bold text-base text-white leading-tight flex items-baseline gap-2">
                  <span>{telemetry.score.toLocaleString()}</span>
                  {telemetry.combo > 1 && (
                    <span className="text-amber-400 font-display text-xs">x{telemetry.combo}</span>
                  )}
                </div>
              </div>

              <div className="text-right">
                <div className="text-slate-400 text-[11px]">
                  {telemetry.courseLengthM > 0 ? 'Track Progress' : 'Distance'}
                </div>
                <div className="font-telemetry font-semibold text-sm text-slate-200 leading-tight">
                  {telemetry.courseLengthM > 0
                    ? `${telemetry.distanceM}m / ${telemetry.courseLengthM}m`
                    : `${telemetry.distanceM.toLocaleString()}m`}
                </div>
              </div>
            </div>

            {telemetry.courseLengthM > 0 && (
              <div className="mt-2 h-1 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-cyan-400 transition-transform duration-100 origin-left"
                  style={{ transform: `scaleX(${progressPct / 100})` }}
                />
              </div>
            )}
          </div>
        </div>

        {/* TOP-RIGHT: Environment Selector, Audio Toggle, Pause & Instant Restart */}
        <div className="pointer-events-auto flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenTrackSelector}
            className="h-10 px-3.5 rounded-lg bg-[#090d16]/86 hover:bg-[#121a2a] border border-white/14 text-slate-100 text-xs sm:text-sm font-medium flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="Select Environment"
          >
            <Map className="w-4 h-4 text-cyan-400 shrink-0" />
            <span>{currentMeta.name}</span>
          </button>

          <button
            type="button"
            onClick={onToggleAudio}
            aria-label={audioEnabled ? 'Mute Audio' : 'Unmute Audio'}
            className="h-10 w-10 rounded-lg bg-[#090d16]/86 hover:bg-[#121a2a] border border-white/14 text-slate-100 flex items-center justify-center transition-colors shrink-0 cursor-pointer"
            title={audioEnabled ? 'Mute Audio' : 'Enable Audio'}
          >
            {audioEnabled ? <Volume2 className="w-4 h-4 text-cyan-400" /> : <VolumeX className="w-4 h-4 text-slate-400" />}
          </button>

          {isPlaying && (
            <button
              type="button"
              onClick={onPause}
              aria-label="Pause"
              className="h-10 w-10 rounded-lg bg-[#090d16]/86 hover:bg-[#121a2a] border border-white/14 text-slate-100 flex items-center justify-center transition-colors shrink-0 cursor-pointer"
              title="Pause (Esc)"
            >
              <Pause className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={onInstantRestart}
            className="h-10 px-3.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 active:scale-[0.98] text-slate-950 font-display font-bold text-xs sm:text-sm tracking-wide flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 cursor-pointer"
            title="Instant Restart (R)"
          >
            <RotateCcw className="w-4 h-4 shrink-0" />
            <span>RESTART</span>
          </button>
        </div>
      </div>

      {/* CENTER-UPPER FLOATING IMPACT CALLOUTS (Non-obstructive) */}
      <div className="pointer-events-none fixed top-24 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5 z-20">
        {callouts.map((c) => {
          const toneStyle =
            c.tone === 'amber'
              ? 'text-amber-300 border-amber-400/35'
              : c.tone === 'red'
              ? 'text-rose-300 border-rose-400/40'
              : c.tone === 'emerald'
              ? 'text-emerald-300 border-emerald-400/40'
              : 'text-cyan-300 border-cyan-400/35';
          return (
            <div
              key={c.id}
              className={`animate-callout px-3.5 py-1.5 rounded-lg bg-[#090d16]/88 border ${toneStyle} flex items-center gap-2.5 shadow-lg`}
            >
              <span className="font-display font-bold text-sm tracking-wider whitespace-nowrap">
                {c.label}
              </span>
              {c.points && (
                <span className="font-telemetry font-bold text-xs text-white whitespace-nowrap">
                  {c.points}
                </span>
              )}
            </div>
          );
        })}
      </div>

      {/* BOTTOM ROW: Bottom-Left Interactive BOOST Bar + Subtle Controls Hint */}
      <div className="flex items-end justify-between gap-4">
        {/* BOTTOM-LEFT: Dedicated Interactive BOOST Button & Bar (Touch + Mouse + Keyboard indicator) */}
        <div
          className={`pointer-events-auto transition-opacity duration-200 ${
            isPlaying ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onBoostChange(true);
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              onBoostChange(false);
            }}
            onPointerLeave={() => onBoostChange(false)}
            onPointerCancel={() => onBoostChange(false)}
            className={`group relative overflow-hidden rounded-xl border px-5 py-3.5 min-w-[184px] sm:min-w-[216px] text-left transition-transform active:scale-[0.97] select-none cursor-pointer ${
              telemetry.isBoosting
                ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                : telemetry.turboCharge >= 15
                ? 'bg-[#090d16]/88 border-cyan-400/45 text-white hover:border-cyan-300'
                : 'bg-[#090d16]/80 border-white/12 text-slate-400'
            }`}
          >
            {/* Dynamic charge fill underlay */}
            <div
              className={`absolute inset-0 origin-left transition-transform duration-75 ${
                telemetry.isBoosting ? 'bg-amber-400/30' : 'bg-cyan-500/22'
              }`}
              style={{ transform: `scaleX(${telemetry.turboCharge / 100})` }}
            />

            <div className="relative flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Flame
                  className={`w-5 h-5 ${
                    telemetry.isBoosting
                      ? 'text-amber-300'
                      : telemetry.turboCharge >= 15
                      ? 'text-cyan-400'
                      : 'text-slate-500'
                  }`}
                />
                <span className="font-display font-bold text-lg tracking-wider">BOOST</span>
              </div>
              <span className="font-telemetry text-xs font-bold text-slate-200">
                {telemetry.turboCharge}%
              </span>
            </div>

            <div className="relative mt-1 text-[11px] text-slate-300/80 whitespace-nowrap">
              Hold Space / W or Press Here
            </div>
          </button>
        </div>

        {/* BOTTOM-RIGHT: Quiet Unboxed Control Reminder */}
        {isPlaying && (
          <div className="hidden sm:flex items-center gap-2.5 text-xs text-slate-300/85 bg-[#090d16]/76 border border-white/10 rounded-lg px-3 py-2">
            <span>Steer: A / D or Drag</span>
            <span aria-hidden="true" className="text-slate-500">·</span>
            <span>Turbo: Space / W</span>
            <span aria-hidden="true" className="text-slate-500">·</span>
            <span>Restart: R</span>
          </div>
        )}
      </div>
    </div>
  );
};
