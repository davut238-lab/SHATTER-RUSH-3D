import { useCallback, useEffect, useRef, useState } from 'react';
import { HudOverlay } from './components/HudOverlay';
import { MenuOverlay } from './components/MenuOverlay';
import { ShatterRushEngine } from './game/ShatterRushEngine';
import { loadSaveData, persistSaveData, recordRunResult } from './game/saveSystem';
import { EnvironmentId, HudTelemetry, ImpactCallout, SaveData } from './game/types';

const INITIAL_TELEMETRY: HudTelemetry = {
  phase: 'menu',
  envId: 'sky_bridge',
  speedKmh: 0,
  topSpeedKmh: 0,
  turboCharge: 68,
  isBoosting: false,
  canShatter: false,
  score: 0,
  combo: 1,
  shatteredCount: 0,
  distanceM: 0,
  courseLengthM: 1650,
  elapsedSec: 0,
  isAirborne: false,
  failReason: null,
  newlyUnlockedEnv: null,
  isNewBest: false,
  endlessBiomeIndex: 0,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ShatterRushEngine | null>(null);

  const [saveData, setSaveData] = useState<SaveData>(() => loadSaveData());
  const saveDataRef = useRef<SaveData>(saveData);
  saveDataRef.current = saveData;

  const [telemetry, setTelemetry] = useState<HudTelemetry>(INITIAL_TELEMETRY);
  const [callouts, setCallouts] = useState<ImpactCallout[]>([]);
  const [trackSelectorOpen, setTrackSelectorOpen] = useState(false);
  const [contextLost, setContextLost] = useState(false);

  const pushCallout = useCallback((callout: ImpactCallout) => {
    setCallouts((prev) => [...prev.slice(-2), callout]);
    window.setTimeout(() => {
      setCallouts((prev) => prev.filter((item) => item.id !== callout.id));
    }, 980);
  }, []);

  // Mount Three.js engine once in isolated ref container
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const engine = new ShatterRushEngine(mount, saveDataRef.current.settings.audioEnabled, {
      onTelemetry: (next) => {
        setTelemetry(next);
      },
      onCallout: (callout) => {
        pushCallout(callout);
      },
      onRunEnded: ({ envId, score, distanceM, finished }) => {
        const result = recordRunResult(saveDataRef.current, envId, score, distanceM, finished);
        saveDataRef.current = result.updated;
        setSaveData(result.updated);
        return {
          isNewBest: result.isNewBest,
          newlyUnlockedEnv: result.newlyUnlockedEnv,
        };
      },
      onWebGlContextLost: () => {
        setContextLost(true);
      },
    });

    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [pushCallout]);

  const handleToggleAudio = useCallback(() => {
    setSaveData((prev) => {
      const nextAudio = !prev.settings.audioEnabled;
      const updated: SaveData = {
        ...prev,
        settings: {
          ...prev.settings,
          audioEnabled: nextAudio,
        },
      };
      persistSaveData(updated);
      engineRef.current?.audio.unlock();
      engineRef.current?.setAudioEnabled(nextAudio);
      return updated;
    });
  }, []);

  const handleToggleUnlockAll = useCallback(() => {
    setSaveData((prev) => {
      const updated: SaveData = {
        ...prev,
        settings: {
          ...prev.settings,
          unlockAllOverride: !prev.settings.unlockAllOverride,
        },
      };
      persistSaveData(updated);
      return updated;
    });
  }, []);

  const handleSelectEnvironment = useCallback((envId: EnvironmentId, startImmediately: boolean) => {
    engineRef.current?.loadEnvironment(envId, startImmediately);
  }, []);

  const handleStartRace = useCallback(() => {
    setTrackSelectorOpen(false);
    engineRef.current?.startRace();
  }, []);

  const handleInstantRestart = useCallback(() => {
    setTrackSelectorOpen(false);
    engineRef.current?.instantRestart();
  }, []);

  const handleOpenTrackSelector = useCallback(() => {
    if (telemetry.phase === 'playing') {
      engineRef.current?.setPhase('paused');
    }
    setTrackSelectorOpen(true);
  }, [telemetry.phase]);

  const handleCloseTrackSelector = useCallback(() => {
    setTrackSelectorOpen(false);
  }, []);

  const handlePause = useCallback(() => {
    engineRef.current?.setPhase('paused');
  }, []);

  const handleResume = useCallback(() => {
    engineRef.current?.setPhase('playing');
  }, []);

  const handleReturnToMenu = useCallback(() => {
    setTrackSelectorOpen(false);
    engineRef.current?.loadEnvironment(telemetry.envId, false);
  }, [telemetry.envId]);

  const handleBoostChange = useCallback((active: boolean) => {
    engineRef.current?.setTouchBoost(active);
  }, []);

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#07090e]">
      {/* Dedicated empty WebGL mount container */}
      <div
        ref={canvasMountRef}
        className="absolute inset-0 w-full h-full"
        aria-label="Shatter Rush 3D Viewport"
      />

      {/* Graceful WebGL fallback if context is lost */}
      {contextLost && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#07090e]/95 p-6">
          <div className="max-w-sm rounded-2xl bg-[#0e1524] border border-white/14 p-6 text-center">
            <h2 className="font-display font-bold text-xl text-white">Graphics Context Interrupted</h2>
            <p className="text-sm text-slate-400 mt-2">
              The 3D WebGL viewport lost its GPU context. Reload to restore rendering.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 px-5 py-2.5 rounded-lg bg-cyan-400 text-slate-950 font-display font-bold text-sm cursor-pointer"
            >
              Reload Game
            </button>
          </div>
        </div>
      )}

      {/* Futuristic Semantic DOM HUD */}
      <HudOverlay
        telemetry={telemetry}
        callouts={callouts}
        audioEnabled={saveData.settings.audioEnabled}
        onToggleAudio={handleToggleAudio}
        onInstantRestart={handleInstantRestart}
        onOpenTrackSelector={handleOpenTrackSelector}
        onPause={handlePause}
        onBoostChange={handleBoostChange}
      />

      {/* Start Menu, Track Selector, Pause, Finish & Wrecked Overlays */}
      <MenuOverlay
        telemetry={telemetry}
        saveData={saveData}
        trackSelectorOpen={trackSelectorOpen}
        onCloseTrackSelector={handleCloseTrackSelector}
        onSelectEnvironment={handleSelectEnvironment}
        onStartRace={handleStartRace}
        onInstantRestart={handleInstantRestart}
        onResume={handleResume}
        onReturnToMenu={handleReturnToMenu}
        onToggleUnlockAll={handleToggleUnlockAll}
      />
    </main>
  );
}
