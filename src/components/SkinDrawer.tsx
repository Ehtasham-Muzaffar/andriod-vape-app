import React from 'react';
import { X, Check, Sparkles, PlayCircle, Lock } from 'lucide-react';
import { MOD_SKINS } from '../data/catalog';
import { ModSkin, SkinId } from '../types/vapor';

interface SkinDrawerProps {
  open: boolean;
  sparks: number;
  selectedSkin: SkinId;
  unlockedSkins: SkinId[];
  adProgress: number | null;
  adTargetLabel: string | null;
  onClose: () => void;
  onSelectSkin: (skinId: SkinId) => void;
  onUnlockWithSparks: (skin: ModSkin) => void;
  onUnlockWithAd: (skin: ModSkin) => void;
}

export const SkinDrawer: React.FC<SkinDrawerProps> = ({
  open,
  sparks,
  selectedSkin,
  unlockedSkins,
  adProgress,
  adTargetLabel,
  onClose,
  onSelectSkin,
  onUnlockWithSparks,
  onUnlockWithAd
}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/70 backdrop-blur-sm">
      <div className="brushed-metal relative flex max-h-[82dvh] w-full max-w-2xl flex-col rounded-t-3xl border-t border-white/15 px-4 pb-6 pt-4 shadow-2xl sm:px-6">
        {/* Drawer Header */}
        <div className="mb-4 flex items-center justify-between">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-zinc-400">
              INDUSTRIAL HARDWARE STUDIO
            </p>
            <h2 className="font-display text-xl font-extrabold text-white">
              SKINS GARAGE
            </h2>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5 rounded-full border border-amber-400/25 bg-amber-400/10 px-3 py-1 text-xs font-bold text-amber-300 tabular-nums">
              <Sparkles className="h-3.5 w-3.5 text-amber-400" />
              <span>{sparks.toLocaleString()}</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Skins Garage"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/5 text-zinc-300 transition hover:bg-white/15 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* 8 Luxury Hardware Skins Grid */}
        <div className="no-scrollbar grid grid-cols-1 gap-3 overflow-y-auto pb-2 sm:grid-cols-2">
          {MOD_SKINS.map((skin) => {
            const isUnlocked = unlockedSkins.includes(skin.id);
            const isEquipped = selectedSkin === skin.id;
            const canAfford = sparks >= skin.cost;

            return (
              <div
                key={skin.id}
                className={`group relative flex flex-col justify-between rounded-2xl border p-3.5 transition ${
                  isEquipped
                    ? 'border-white/40 bg-white/[0.08]'
                    : 'border-white/10 bg-black/40 hover:border-white/20'
                }`}
              >
                <div className="flex items-start gap-3">
                  {/* Material Swatch Preview */}
                  <div
                    className="relative h-14 w-12 shrink-0 overflow-hidden rounded-xl border border-white/20 shadow-inner"
                    style={{ background: skin.previewGradient }}
                  >
                    <span
                      className="absolute inset-y-2 left-0.5 w-1 rounded-full"
                      style={{
                        backgroundColor: skin.ledHex,
                        boxShadow: `0 0 8px ${skin.ledHex}`
                      }}
                    />
                    <span
                      className="absolute inset-y-2 right-0.5 w-1 rounded-full"
                      style={{
                        backgroundColor: skin.ledHex,
                        boxShadow: `0 0 8px ${skin.ledHex}`
                      }}
                    />
                    {!isUnlocked && (
                      <div className="absolute inset-0 flex items-center justify-center bg-black/45">
                        <Lock className="h-4 w-4 text-white/90" />
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display truncate text-sm font-bold text-white">
                        {skin.name}
                      </h3>
                      {isEquipped && (
                        <span className="flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-zinc-950">
                          <Check className="h-3 w-3" />
                          ACTIVE
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-[11px] leading-snug text-zinc-400">
                      {skin.subtitle}
                    </p>
                  </div>
                </div>

                {/* Action Footer */}
                <div className="mt-3 flex items-center gap-2">
                  {isUnlocked ? (
                    <button
                      type="button"
                      onClick={() => onSelectSkin(skin.id)}
                      disabled={isEquipped}
                      className={`w-full rounded-xl py-1.5 text-xs font-bold tracking-wide transition ${
                        isEquipped
                          ? 'cursor-default bg-white/10 text-zinc-400'
                          : 'bg-white text-zinc-950 hover:bg-zinc-200 active:scale-[0.98]'
                      }`}
                    >
                      {isEquipped ? 'EQUIPPED' : 'EQUIP CHASSIS'}
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => onUnlockWithSparks(skin)}
                        disabled={!canAfford}
                        className={`flex flex-1 items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-bold tabular-nums transition ${
                          canAfford
                            ? 'bg-amber-400 text-zinc-950 hover:bg-amber-300'
                            : 'cursor-not-allowed border border-white/10 bg-white/5 text-zinc-500'
                        }`}
                      >
                        <Sparkles className="h-3 w-3" />
                        <span>{skin.cost}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onUnlockWithAd(skin)}
                        className="flex flex-[1.5] items-center justify-center gap-1.5 rounded-xl border border-cyan-400/40 bg-cyan-500/15 py-1.5 text-[11px] font-bold text-cyan-200 transition hover:bg-cyan-500/25 active:scale-[0.98]"
                      >
                        <PlayCircle className="h-3.5 w-3.5" />
                        <span>Unlock Free via Ad</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Play Store Safe Footnote */}
        <p className="mt-2 text-center text-[10px] text-zinc-500">
          VAPORFLOW 3D • Interactive Digital Fluid-Physics &amp; ASMR Vapor Toy
        </p>

        {/* Rewarded Ad Simulation Overlay (Web fallback) */}
        {adProgress !== null && (
          <div className="absolute inset-0 z-50 flex flex-col items-center justify-center rounded-t-3xl bg-black/90 px-6 text-center backdrop-blur-md">
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-cyan-400">
              REWARDED AD PREVIEW
            </p>
            <h3 className="font-display mt-2 text-lg font-bold text-white">
              Unlocking {adTargetLabel}...
            </h3>
            <div className="mt-4 h-2 w-64 overflow-hidden rounded-full bg-white/15">
              <div
                className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-fuchsia-400 transition-all duration-75"
                style={{ width: `${adProgress}%` }}
              />
            </div>
            <span className="mt-2 text-xs text-zinc-400 tabular-nums">{adProgress}%</span>
          </div>
        )}
      </div>
    </div>
  );
};
