import { Capacitor } from '@capacitor/core';
import { AdMob, RewardAdOptions } from '@capacitor-community/admob';
import { MOD_SKINS, VAPOR_COLORS } from '../data/catalog';
import { SkinId, VaporColorId } from '../types/vapor';

const STORAGE_KEY = 'vaporflow_3d_profile_v1';

// Official Google AdMob Android Rewarded Test Unit ID (replace with production ID before Play Store release)
const ANDROID_REWARDED_AD_UNIT = 'ca-app-pub-3940256099942544/5224354917';

export interface PlayerProgress {
  sparks: number;
  unlockedSkins: SkinId[];
  unlockedColors: VaporColorId[];
  selectedSkin: SkinId;
  selectedColor: VaporColorId;
}

const DEFAULT_PROGRESS: PlayerProgress = {
  sparks: 120,
  unlockedSkins: MOD_SKINS.filter((s) => s.cost === 0).map((s) => s.id),
  unlockedColors: VAPOR_COLORS.filter((c) => c.cost === 0).map((c) => c.id),
  selectedSkin: 'obsidian-carbon',
  selectedColor: 'electric-cyan'
};

class AdManagerService {
  private admobInitialized = false;

  public loadProgress(): PlayerProgress {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULT_PROGRESS };
      const parsed = JSON.parse(raw) as Partial<PlayerProgress>;
      return {
        sparks: typeof parsed.sparks === 'number' ? parsed.sparks : DEFAULT_PROGRESS.sparks,
        unlockedSkins: Array.isArray(parsed.unlockedSkins)
          ? Array.from(new Set([...DEFAULT_PROGRESS.unlockedSkins, ...parsed.unlockedSkins]))
          : [...DEFAULT_PROGRESS.unlockedSkins],
        unlockedColors: Array.isArray(parsed.unlockedColors)
          ? Array.from(new Set([...DEFAULT_PROGRESS.unlockedColors, ...parsed.unlockedColors]))
          : [...DEFAULT_PROGRESS.unlockedColors],
        selectedSkin: parsed.selectedSkin ?? DEFAULT_PROGRESS.selectedSkin,
        selectedColor: parsed.selectedColor ?? DEFAULT_PROGRESS.selectedColor
      };
    } catch {
      return { ...DEFAULT_PROGRESS };
    }
  }

  public saveProgress(progress: PlayerProgress): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
    } catch {
      // Ignore storage quota errors
    }
  }

  public async initializeAdMob(): Promise<void> {
    if (this.admobInitialized || !Capacitor.isNativePlatform()) return;
    try {
      await AdMob.initialize({
        initializeForTesting: true
      });
      this.admobInitialized = true;
    } catch {
      this.admobInitialized = false;
    }
  }

  /**
   * Launches a Capacitor AdMob Rewarded Video on Android,
   * or a clean 2-second simulated rewarded preview in web browser.
   */
  public async showRewardedUnlockAd(
    onProgressTick?: (pct: number) => void
  ): Promise<boolean> {
    if (Capacitor.isNativePlatform()) {
      try {
        await this.initializeAdMob();
        const options: RewardAdOptions = {
          adId: ANDROID_REWARDED_AD_UNIT,
          isTesting: true
        };
        await AdMob.prepareRewardVideoAd(options);
        const reward = await AdMob.showRewardVideoAd();
        return Boolean(reward && reward.amount >= 0);
      } catch {
        return false;
      }
    }

    // Web browser simulated 2-second rewarded ad fallback
    return new Promise((resolve) => {
      const durationMs = 2000;
      const start = performance.now();
      const timer = window.setInterval(() => {
        const pct = Math.min(100, Math.round(((performance.now() - start) / durationMs) * 100));
        onProgressTick?.(pct);
        if (pct >= 100) {
          window.clearInterval(timer);
          resolve(true);
        }
      }, 60);
    });
  }
}

export const adManager = new AdManagerService();
