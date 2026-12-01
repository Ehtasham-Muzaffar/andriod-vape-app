import React from 'react';
import { Sparkles, Mic, MicOff, Volume2, VolumeX, Eraser } from 'lucide-react';
import { TRICKS } from '../data/catalog';
import { TrickId } from '../types/vapor';

interface TopHudProps {
  sparks: number;
  activeTrick: TrickId;
  ledHex: string;
  micEnabled: boolean;
  muted: boolean;
  onSelectTrick: (trick: TrickId) => void;
  onToggleMic: () => void;
  onToggleMute: () => void;
  onClearSmoke: () => void;
}

export const TopHud: React.FC<TopHudProps> = ({
  sparks,
  activeTrick,
  ledHex,
  micEnabled,
  muted,
  onSelectTrick,
  onToggleMic,
  onToggleMute,
  onClearSmoke
}) => {
  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex flex-col items-center gap-2 px-3 pt-3 sm:px-5 sm:pt-4">
      <div className="pointer-events-auto flex w-full max-w-2xl items-center justify-between gap-2">
        {/* Brand + Cloud Sparks Pill */}
        <div className="glass-pill flex items-center gap-2.5 rounded-full px-3 py-1.5">
          <div className="flex items-center gap-1.5">
            <span
              className="h-2 w-2 rounded-full"
              style={{
                backgroundColor: ledHex,
                boxShadow: `0 0 10px ${ledHex}`
              }}
            />
            <span className="font-display text-xs font-extrabold tracking-wider text-white sm:text-sm">
              VAPORFLOW
            </span>
          </div>
          <div className="h-3.5 w-px bg-white/15" />
          <div className="flex items-center gap-1 text-xs font-semibold text-amber-300 tabular-nums">
            <Sparkles className="h-3.5 w-3.5 text-amber-400" />
            <span>{sparks.toLocaleString()}</span>
          </div>
        </div>

        {/* Utility Hardware Buttons: Mic Blow, Mute, Clear Canvas */}
        <div className="glass-pill flex items-center gap-1 rounded-full p-1">
          <button
            type="button"
            onClick={onToggleMic}
            title={micEnabled ? 'Disable Mic Blow-to-Disperse' : 'Enable Mic Blow-to-Disperse'}
            className={`flex h-8 w-8 items-center justify-center rounded-full transition ${
              micEnabled
                ? 'bg-cyan-500/25 text-cyan-300 ring-1 ring-cyan-400/50'
                : 'text-zinc-400 hover:bg-white/10 hover:text-white'
            }`}
          >
            {micEnabled ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            title={muted ? 'Unmute ASMR Audio' : 'Mute ASMR Audio'}
            className={`flex h-8 w-8 items-center justify-center rounded-full transition ${
              muted
                ? 'bg-rose-500/20 text-rose-300'
                : 'text-zinc-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={onClearSmoke}
            title="Clean Canvas (Clear Smoke)"
            className="flex h-8 w-8 items-center justify-center rounded-full text-zinc-300 transition hover:bg-white/10 hover:text-white active:scale-90"
          >
            <Eraser className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Quick-Switch Tricks Pill Bar */}
      <nav
        aria-label="Vapor Trick Selector"
        className="pointer-events-auto glass-pill flex items-center gap-1 rounded-full p-1"
      >
        {TRICKS.map((trick) => {
          const active = trick.id === activeTrick;
          return (
            <button
              key={trick.id}
              type="button"
              onClick={() => onSelectTrick(trick.id)}
              className={`rounded-full px-3 py-1 text-[11px] font-semibold tracking-wide transition sm:px-3.5 sm:text-xs ${
                active
                  ? 'bg-white text-zinc-950 shadow-sm'
                  : 'text-zinc-400 hover:bg-white/10 hover:text-zinc-100'
              }`}
            >
              {trick.shortLabel}
            </button>
          );
        })}
      </nav>
    </header>
  );
};
