export type TrickId = 'cloud' | 'oring' | 'double-halo' | 'tornado';

export type SkinId =
  | 'obsidian-carbon'
  | 'brushed-titanium'
  | 'dubai-gold'
  | 'cyberpunk-prism'
  | 'damascus-steel'
  | 'frosted-quartz'
  | 'stealth-emerald'
  | 'solar-plasma';

export type VaporColorId =
  | 'pure-white'
  | 'electric-cyan'
  | 'neon-magenta'
  | 'solar-gold'
  | 'toxic-emerald'
  | 'chromatic';

export interface ModSkin {
  id: SkinId;
  name: string;
  subtitle: string;
  materialType:
    | 'carbon'
    | 'titanium'
    | 'gold'
    | 'prism'
    | 'damascus'
    | 'quartz'
    | 'emerald'
    | 'plasma';
  ledHex: string;
  accentHex: string;
  oledHex: string;
  previewGradient: string;
  cost: number; // 0 = free default
}

export interface VaporColor {
  id: VaporColorId;
  name: string;
  hex: string;
  rgb: [number, number, number]; // normalized 0..1
  chromatic?: boolean;
  cost: number; // 0 = free
}

export interface TrickMeta {
  id: TrickId;
  label: string;
  shortLabel: string;
  description: string;
  sparksReward: number;
}

export interface EngineTelemetry {
  wattage: number;
  ohm: number;
  tempC: number;
  coilHeat: number; // 0..1
  airflow: number; // 15..65 deg
  isFiring: boolean;
  micLevel: number; // 0..1
  fps: number;
}
