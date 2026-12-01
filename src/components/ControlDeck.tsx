import React, { useRef, useState } from 'react';
import { Layers, Lock, Wind, Flame } from 'lucide-react';
import { VAPOR_COLORS } from '../data/catalog';
import { ModSkin, VaporColorId } from '../types/vapor';

interface ControlDeckProps {
  wattage: number;
  airflow: number;
  activeSkin: ModSkin;
  selectedColor: VaporColorId;
  unlockedColors: VaporColorId[];
  thermalRingRef: React.RefObject<SVGCircleElement>;
  tempReadoutRef: React.RefObject<HTMLSpanElement>;
  onFireChange: (firing: boolean) => void;
  onWattageChange: (w: number) => void;
  onAirflowChange: (deg: number) => void;
  onSelectColor: (colorId: VaporColorId) => void;
  onOpenSkins: () => void;
}

const RING_RADIUS = 38;
export const THERMAL_RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export const ControlDeck: React.FC<ControlDeckProps> = ({
  wattage,
  airflow,
  activeSkin,
  selectedColor,
  unlockedColors,
  thermalRingRef,
  tempReadoutRef,
  onFireChange,
  onWattageChange,
  onAirflowChange,
  onSelectColor,
  onOpenSkins
}) => {
  const [isPressingFire, setIsPressingFire] = useState(false);
  const dialDragStart = useRef<{ y: number; startW: number } | null>(null);

  const handleFireStart = (e: React.PointerEvent) => {
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    setIsPressingFire(true);
    onFireChange(true);
  };

  const handleFireEnd = () => {
    if (!isPressingFire) return;
    setIsPressingFire(false);
    onFireChange(false);
  };

  // Rotary Wattage Dial vertical drag interaction
  const handleDialDown = (e: React.PointerEvent) => {
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    dialDragStart.current = { y: e.clientY, startW: wattage };
  };

  const handleDialMove = (e: React.PointerEvent) => {
    if (!dialDragStart.current) return;
    const dy = dialDragStart.current.y - e.clientY;
    const next = Math.max(15, Math.min(200, Math.round(dialDragStart.current.startW + dy * 1.1)));
    if (next !== wattage) {
      onWattageChange(next);
    }
  };

  const handleDialUp = () => {
    dialDragStart.current = null;
  };

  // Dial rotation angle (-135deg at 15W -> +135deg at 200W)
  const dialAngle = -135 + ((wattage - 15) / (200 - 15)) * 270;

  return (
    <section className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex flex-col items-center px-3 pb-3 sm:pb-4">
      <div className="pointer-events-auto brushed-metal shadow-hardware w-full max-w-xl rounded-3xl border border-white/10 px-3.5 py-3 sm:px-5 sm:py-3.5">
        {/* Top Row: Vapor Color Dots + Skins Garage Button */}
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <span className="hidden text-[10px] font-semibold uppercase tracking-widest text-zinc-500 sm:inline">
              VAPOR
            </span>
            {VAPOR_COLORS.map((c) => {
              const unlocked = unlockedColors.includes(c.id);
              const active = selectedColor === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onSelectColor(c.id)}
                  title={unlocked ? c.name : `${c.name} (Tap to unlock)`}
                  className={`relative flex h-6 w-6 items-center justify-center rounded-full transition active:scale-90 ${
                    active ? 'scale-110 ring-2 ring-white ring-offset-2 ring-offset-[#101319]' : 'opacity-80 hover:opacity-100'
                  }`}
                  style={{
                    background: c.chromatic
                      ? 'conic-gradient(#00f0ff, #ff2bd6, #ffb830, #10f59b, #00f0ff)'
                      : c.hex,
                    boxShadow: active ? `0 0 12px ${c.hex}` : 'inset 0 1px 2px rgba(255,255,255,0.4)'
                  }}
                >
                  {!unlocked && (
                    <Lock className="h-2.5 w-2.5 text-zinc-950 drop-shadow" strokeWidth={2.8} />
                  )}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onOpenSkins}
            className="flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 text-[11px] font-bold tracking-wider text-zinc-100 transition hover:bg-white/15 active:scale-95"
          >
            <Layers className="h-3.5 w-3.5" style={{ color: activeSkin.ledHex }} />
            <span className="font-display">SKINS GARAGE</span>
          </button>
        </div>

        {/* Main Tactile Deck Row: Rotary Wattage Dial | Knurled Fire Button | Airflow & OLED */}
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-4">
          {/* Left: Rotary Wattage Dial */}
          <div className="flex items-center gap-2.5">
            <div
              role="slider"
              aria-label="Wattage Dial"
              aria-valuemin={15}
              aria-valuemax={200}
              aria-valuenow={wattage}
              tabIndex={0}
              onPointerDown={handleDialDown}
              onPointerMove={handleDialMove}
              onPointerUp={handleDialUp}
              onPointerCancel={handleDialUp}
              className="knurled-ring shadow-button relative flex h-14 w-14 shrink-0 cursor-ns-resize items-center justify-center rounded-full border border-white/15 p-1.5"
              title="Drag up/down to adjust wattage (15W–200W)"
            >
              <div
                className="relative flex h-full w-full items-center justify-center rounded-full bg-gradient-to-b from-zinc-700 to-zinc-950 shadow-inner"
                style={{ transform: `rotate(${dialAngle}deg)` }}
              >
                <span
                  className="absolute top-1.5 h-2.5 w-1 rounded-full"
                  style={{
                    backgroundColor: activeSkin.ledHex,
                    boxShadow: `0 0 6px ${activeSkin.ledHex}`
                  }}
                />
              </div>
            </div>

            <div className="min-w-0">
              <div className="flex items-baseline gap-0.5 tabular-nums">
                <span
                  className="text-lg font-bold leading-none sm:text-xl"
                  style={{ color: activeSkin.oledHex }}
                >
                  {wattage}
                </span>
                <span className="text-[10px] font-semibold text-zinc-400">W</span>
              </div>
              <div className="mt-1 flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onWattageChange(Math.max(15, wattage - 10))}
                  className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-zinc-300 hover:bg-white/20"
                >
                  −
                </button>
                <button
                  type="button"
                  onClick={() => onWattageChange(Math.min(200, wattage + 10))}
                  className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-zinc-300 hover:bg-white/20"
                >
                  +
                </button>
              </div>
            </div>
          </div>

          {/* Center: Physical Knurled Aluminum Fire Button with 60fps SVG Thermal Ring */}
          <div className="relative flex items-center justify-center">
            <svg
              className="pointer-events-none h-[88px] w-[88px] -rotate-90"
              viewBox="0 0 88 88"
            >
              <circle
                cx="44"
                cy="44"
                r={RING_RADIUS}
                fill="none"
                stroke="rgba(255,255,255,0.09)"
                strokeWidth="4"
              />
              <circle
                ref={thermalRingRef}
                cx="44"
                cy="44"
                r={RING_RADIUS}
                fill="none"
                stroke={activeSkin.ledHex}
                strokeWidth="4"
                strokeLinecap="round"
                strokeDasharray={THERMAL_RING_CIRCUMFERENCE}
                strokeDashoffset={THERMAL_RING_CIRCUMFERENCE}
                style={{
                  filter: `drop-shadow(0 0 6px ${activeSkin.ledHex})`
                }}
              />
            </svg>

            <button
              type="button"
              onPointerDown={handleFireStart}
              onPointerUp={handleFireEnd}
              onPointerCancel={handleFireEnd}
              onPointerLeave={handleFireEnd}
              aria-label="Hold to Fire Vaporizer Coil"
              className={`knurled-ring shadow-button absolute flex h-[70px] w-[70px] items-center justify-center rounded-full border border-white/20 p-1.5 transition-transform duration-75 ${
                isPressingFire ? 'scale-95' : 'scale-100'
              }`}
            >
              <div
                className="flex h-full w-full flex-col items-center justify-center rounded-full bg-gradient-to-b from-zinc-600 via-zinc-800 to-zinc-950"
                style={{
                  boxShadow: isPressingFire
                    ? `inset 0 2px 10px rgba(0,0,0,0.85), 0 0 14px ${activeSkin.ledHex}55`
                    : 'inset 0 1px 2px rgba(255,255,255,0.28)'
                }}
              >
                <Flame
                  className="h-5 w-5 transition-colors"
                  style={{
                    color: isPressingFire ? activeSkin.ledHex : '#d4d4d8',
                    filter: isPressingFire ? `drop-shadow(0 0 6px ${activeSkin.ledHex})` : 'none'
                  }}
                />
                <span className="mt-0.5 text-[9px] font-bold tracking-widest text-zinc-300">
                  FIRE
                </span>
              </div>
            </button>
          </div>

          {/* Right: OLED Micro-Telemetry + Airflow Valve Slider */}
          <div className="flex flex-col items-end gap-1.5">
            <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-black/60 px-2 py-1 text-[10px] tabular-nums">
              <span className="text-zinc-400">0.18Ω</span>
              <span className="h-2.5 w-px bg-white/15" />
              <span ref={tempReadoutRef} className="font-semibold text-zinc-200">
                28°C
              </span>
            </div>

            <div className="flex w-full max-w-[132px] flex-col gap-0.5">
              <div className="flex items-center justify-between text-[9px] font-semibold tracking-wider text-zinc-400 tabular-nums">
                <span className="flex items-center gap-1">
                  <Wind className="h-3 w-3 text-zinc-400" />
                  AIRFLOW
                </span>
                <span>{airflow}°</span>
              </div>
              <input
                type="range"
                min={15}
                max={65}
                value={airflow}
                onChange={(e) => onAirflowChange(Number(e.target.value))}
                aria-label="Airflow Valve Angle"
                className="airflow-slider w-full"
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
