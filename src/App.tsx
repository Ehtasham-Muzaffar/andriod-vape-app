import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Sparkles, PlayCircle, X } from 'lucide-react';
import { VaporEngine } from './engine/VaporEngine';
import { adManager, PlayerProgress } from './services/AdManager';
import { getSkinById, getVaporColorById } from './data/catalog';
import { ModSkin, SkinId, TrickId, VaporColor, VaporColorId } from './types/vapor';
import { TopHud } from './components/TopHud';
import { ControlDeck, THERMAL_RING_CIRCUMFERENCE } from './components/ControlDeck';
import { SkinDrawer } from './components/SkinDrawer';

export const App: React.FC = () => {
  const fluidCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const modCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<VaporEngine | null>(null);

  // Direct DOM refs updated at 60fps inside VaporEngine (zero React re-renders)
  const thermalRingRef = useRef<SVGCircleElement>(null);
  const tempReadoutRef = useRef<HTMLSpanElement>(null);

  const [progress, setProgress] = useState<PlayerProgress>(() => adManager.loadProgress());
  const [activeTrick, setActiveTrick] = useState<TrickId>('cloud');
  const [wattage, setWattage] = useState<number>(85);
  const [airflow, setAirflow] = useState<number>(42);
  const [muted, setMuted] = useState<boolean>(false);
  const [micEnabled, setMicEnabled] = useState<boolean>(false);
  const [skinsOpen, setSkinsOpen] = useState<boolean>(false);

  // Locked color quick-unlock modal state
  const [pendingColorUnlock, setPendingColorUnlock] = useState<VaporColor | null>(null);
  const [adProgress, setAdProgress] = useState<number | null>(null);
  const [adTargetLabel, setAdTargetLabel] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 2400);
  }, []);

  // Debounced profile persistence so localStorage never blocks the main thread during smoke
  useEffect(() => {
    const timer = window.setTimeout(() => {
      adManager.saveProgress(progress);
    }, 1500);
    const flushNow = () => adManager.saveProgress(progress);
    window.addEventListener('pagehide', flushNow);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pagehide', flushNow);
    };
  }, [progress]);

  // Boot standalone 60fps VaporEngine once
  useEffect(() => {
    const fluidCanvas = fluidCanvasRef.current;
    const modCanvas = modCanvasRef.current;
    if (!fluidCanvas || !modCanvas) return;

    void adManager.initializeAdMob();

    const engine = new VaporEngine(fluidCanvas, modCanvas, {
      onSparksEarned: (amount) => {
        setProgress((prev) => ({
          ...prev,
          sparks: prev.sparks + amount
        }));
      }
    });

    engine.attachHudRefs(
      thermalRingRef.current,
      THERMAL_RING_CIRCUMFERENCE,
      tempReadoutRef.current
    );

    const initial = adManager.loadProgress();
    engine.setSkin(initial.selectedSkin);
    engine.setVaporColor(initial.selectedColor);
    engineRef.current = engine;

    // Desktop keyboard Spacebar hold-to-fire convenience
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        engine.setFiring(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault();
        engine.setFiring(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleFireChange = useCallback((firing: boolean) => {
    engineRef.current?.setFiring(firing);
  }, []);

  const handleWattageChange = useCallback((w: number) => {
    setWattage(w);
    engineRef.current?.setWattage(w);
  }, []);

  const handleAirflowChange = useCallback((deg: number) => {
    setAirflow(deg);
    engineRef.current?.setAirflow(deg);
  }, []);

  const handleSelectTrick = useCallback((trick: TrickId) => {
    setActiveTrick(trick);
    engineRef.current?.setTrick(trick);
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      engineRef.current?.setMuted(next);
      return next;
    });
  }, []);

  const handleToggleMic = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine) return;
    if (micEnabled) {
      await engine.toggleMicBlow(false);
      setMicEnabled(false);
      showToast('Mic Blow-to-Disperse OFF');
    } else {
      const granted = await engine.toggleMicBlow(true);
      setMicEnabled(granted);
      showToast(
        granted
          ? 'Blow into mic to disperse vapor!'
          : 'Microphone permission unavailable'
      );
    }
  }, [micEnabled, showToast]);

  const handleClearSmoke = useCallback(() => {
    engineRef.current?.clearSmoke();
  }, []);

  const handleSelectSkin = useCallback((skinId: SkinId) => {
    setProgress((prev) => ({ ...prev, selectedSkin: skinId }));
    engineRef.current?.setSkin(skinId);
  }, []);

  const handleUnlockSkinSparks = useCallback(
    (skin: ModSkin) => {
      setProgress((prev) => {
        if (prev.sparks < skin.cost || prev.unlockedSkins.includes(skin.id)) return prev;
        return {
          ...prev,
          sparks: prev.sparks - skin.cost,
          unlockedSkins: [...prev.unlockedSkins, skin.id],
          selectedSkin: skin.id
        };
      });
      engineRef.current?.setSkin(skin.id);
      showToast(`${skin.name} unlocked!`);
    },
    [showToast]
  );

  const handleUnlockSkinAd = useCallback(
    async (skin: ModSkin) => {
      setAdTargetLabel(skin.name);
      setAdProgress(0);
      const rewarded = await adManager.showRewardedUnlockAd((pct) => setAdProgress(pct));
      setAdProgress(null);
      setAdTargetLabel(null);

      if (rewarded) {
        setProgress((prev) => ({
          ...prev,
          unlockedSkins: prev.unlockedSkins.includes(skin.id)
            ? prev.unlockedSkins
            : [...prev.unlockedSkins, skin.id],
          selectedSkin: skin.id
        }));
        engineRef.current?.setSkin(skin.id);
        showToast(`${skin.name} unlocked free!`);
      } else {
        showToast('Rewarded ad cancelled');
      }
    },
    [showToast]
  );

  const handleSelectColor = useCallback(
    (colorId: VaporColorId) => {
      const color = getVaporColorById(colorId);
      if (!progress.unlockedColors.includes(colorId)) {
        setPendingColorUnlock(color);
        return;
      }
      setProgress((prev) => ({ ...prev, selectedColor: colorId }));
      engineRef.current?.setVaporColor(colorId);
    },
    [progress.unlockedColors]
  );

  const handleUnlockColorSparks = useCallback(
    (color: VaporColor) => {
      if (progress.sparks < color.cost) return;
      setProgress((prev) => ({
        ...prev,
        sparks: prev.sparks - color.cost,
        unlockedColors: [...prev.unlockedColors, color.id],
        selectedColor: color.id
      }));
      engineRef.current?.setVaporColor(color.id);
      setPendingColorUnlock(null);
      showToast(`${color.name} vapor unlocked!`);
    },
    [progress.sparks, showToast]
  );

  const handleUnlockColorAd = useCallback(
    async (color: VaporColor) => {
      setAdTargetLabel(color.name);
      setAdProgress(0);
      const rewarded = await adManager.showRewardedUnlockAd((pct) => setAdProgress(pct));
      setAdProgress(null);
      setAdTargetLabel(null);
      setPendingColorUnlock(null);

      if (rewarded) {
        setProgress((prev) => ({
          ...prev,
          unlockedColors: prev.unlockedColors.includes(color.id)
            ? prev.unlockedColors
            : [...prev.unlockedColors, color.id],
          selectedColor: color.id
        }));
        engineRef.current?.setVaporColor(color.id);
        showToast(`${color.name} vapor unlocked!`);
      }
    },
    [showToast]
  );

  const activeSkin = getSkinById(progress.selectedSkin);

  return (
    <main className="relative h-[100dvh] w-full overflow-hidden bg-[#07080a]">
      {/* Layer 1: Fullscreen Interactive GPU Navier-Stokes Fluid Smoke Canvas */}
      <canvas
        ref={fluidCanvasRef}
        className="absolute inset-0 h-full w-full cursor-crosshair touch-none"
      />

      {/* Layer 2: Transparent Three.js PBR 3D Hardware Mod Overlay */}
      <canvas
        ref={modCanvasRef}
        className="pointer-events-none absolute inset-0 h-full w-full"
      />

      {/* Layer 3: Top Minimal Translucent HUD */}
      <TopHud
        sparks={progress.sparks}
        activeTrick={activeTrick}
        ledHex={activeSkin.ledHex}
        micEnabled={micEnabled}
        muted={muted}
        onSelectTrick={handleSelectTrick}
        onToggleMic={handleToggleMic}
        onToggleMute={handleToggleMute}
        onClearSmoke={handleClearSmoke}
      />

      {/* Floating status toast */}
      {toast && (
        <div className="pointer-events-none fixed inset-x-0 top-28 z-30 flex justify-center px-4">
          <div className="glass-pill rounded-full px-4 py-1.5 text-xs font-semibold text-white">
            {toast}
          </div>
        </div>
      )}

      {/* Layer 4: Bottom Tactile Industrial Control Deck */}
      <ControlDeck
        wattage={wattage}
        airflow={airflow}
        activeSkin={activeSkin}
        selectedColor={progress.selectedColor}
        unlockedColors={progress.unlockedColors}
        thermalRingRef={thermalRingRef}
        tempReadoutRef={tempReadoutRef}
        onFireChange={handleFireChange}
        onWattageChange={handleWattageChange}
        onAirflowChange={handleAirflowChange}
        onSelectColor={handleSelectColor}
        onOpenSkins={() => setSkinsOpen(true)}
      />

      {/* Layer 5: Slide-Up Skins Garage Studio */}
      <SkinDrawer
        open={skinsOpen}
        sparks={progress.sparks}
        selectedSkin={progress.selectedSkin}
        unlockedSkins={progress.unlockedSkins}
        adProgress={adProgress}
        adTargetLabel={adTargetLabel}
        onClose={() => setSkinsOpen(false)}
        onSelectSkin={handleSelectSkin}
        onUnlockWithSparks={handleUnlockSkinSparks}
        onUnlockWithAd={handleUnlockSkinAd}
      />

      {/* Locked Vapor Color Quick Unlock Modal */}
      {pendingColorUnlock && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 px-4 backdrop-blur-sm">
          <div className="brushed-metal relative w-full max-w-sm rounded-3xl border border-white/15 p-5 shadow-2xl">
            <button
              type="button"
              onClick={() => setPendingColorUnlock(null)}
              className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-full bg-white/5 text-zinc-400 hover:bg-white/15 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-3">
              <span
                className="h-11 w-11 rounded-2xl border border-white/25"
                style={{
                  background: pendingColorUnlock.chromatic
                    ? 'conic-gradient(#00f0ff, #ff2bd6, #ffb830, #10f59b, #00f0ff)'
                    : pendingColorUnlock.hex,
                  boxShadow: `0 0 18px ${pendingColorUnlock.hex}66`
                }}
              />
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-widest text-zinc-400">
                  AURORA VAPOR PALETTE
                </p>
                <h3 className="font-display text-lg font-bold text-white">
                  {pendingColorUnlock.name}
                </h3>
              </div>
            </div>

            {adProgress !== null ? (
              <div className="mt-5">
                <p className="text-xs text-cyan-300">Rewarded Ad Preview ({adProgress}%)</p>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/15">
                  <div
                    className="h-full rounded-full bg-cyan-400 transition-all duration-75"
                    style={{ width: `${adProgress}%` }}
                  />
                </div>
              </div>
            ) : (
              <div className="mt-5 flex flex-col gap-2">
                <button
                  type="button"
                  disabled={progress.sparks < pendingColorUnlock.cost}
                  onClick={() => handleUnlockColorSparks(pendingColorUnlock)}
                  className={`flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold tabular-nums transition ${
                    progress.sparks >= pendingColorUnlock.cost
                      ? 'bg-amber-400 text-zinc-950 hover:bg-amber-300'
                      : 'cursor-not-allowed border border-white/10 bg-white/5 text-zinc-500'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Unlock for {pendingColorUnlock.cost} Sparks</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleUnlockColorAd(pendingColorUnlock)}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-cyan-400/40 bg-cyan-500/15 py-2.5 text-xs font-bold text-cyan-200 transition hover:bg-cyan-500/25"
                >
                  <PlayCircle className="h-4 w-4" />
                  <span>Unlock Free via Ad</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </main>
  );
};

export default App;
