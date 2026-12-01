import { ModSkin, TrickMeta, VaporColor } from '../types/vapor';

export const MOD_SKINS: ModSkin[] = [
  {
    id: 'obsidian-carbon',
    name: 'Obsidian Carbon',
    subtitle: 'Matte forged carbon fiber • Electric cyan LED',
    materialType: 'carbon',
    ledHex: '#00f0ff',
    accentHex: '#22d3ee',
    oledHex: '#00f0ff',
    previewGradient: 'linear-gradient(135deg, #101318 0%, #1d232d 50%, #090b0f 100%)',
    cost: 0
  },
  {
    id: 'brushed-titanium',
    name: 'Brushed Titanium',
    subtitle: 'Raw aerospace silver • Ice-white OLED',
    materialType: 'titanium',
    ledHex: '#e2f1ff',
    accentHex: '#cbd5e1',
    oledHex: '#f1f5f9',
    previewGradient: 'linear-gradient(135deg, #6b7280 0%, #cbd5e1 48%, #475569 100%)',
    cost: 0
  },
  {
    id: 'dubai-gold',
    name: '24K Dubai Gold',
    subtitle: 'Mirror-polished bullion chassis • Warm amber glow',
    materialType: 'gold',
    ledHex: '#ffb020',
    accentHex: '#f59e0b',
    oledHex: '#fcd34d',
    previewGradient: 'linear-gradient(135deg, #8a6010 0%, #ffd86b 45%, #b57d14 100%)',
    cost: 400
  },
  {
    id: 'cyberpunk-prism',
    name: 'Cyberpunk Prism',
    subtitle: 'Iridescent anodized violet/teal • Magenta pulse',
    materialType: 'prism',
    ledHex: '#ff2bd6',
    accentHex: '#a855f7',
    oledHex: '#f472b6',
    previewGradient: 'linear-gradient(135deg, #4c1d95 0%, #06b6d4 52%, #db2777 100%)',
    cost: 600
  },
  {
    id: 'damascus-steel',
    name: 'Damascus Steel',
    subtitle: 'Procedural folded wave steel • Crimson glow',
    materialType: 'damascus',
    ledHex: '#ff284c',
    accentHex: '#f43f5e',
    oledHex: '#fb7185',
    previewGradient: 'repeating-linear-gradient(125deg, #1f242d 0px, #475163 6px, #161a21 12px)',
    cost: 800
  },
  {
    id: 'frosted-quartz',
    name: 'Frosted Quartz',
    subtitle: 'Translucent glass body • Glowing copper coil',
    materialType: 'quartz',
    ledHex: '#ff8a4c',
    accentHex: '#fb923c',
    oledHex: '#fed7aa',
    previewGradient: 'linear-gradient(135deg, rgba(226,232,240,0.45) 0%, rgba(148,163,184,0.25) 55%, rgba(251,146,60,0.4) 100%)',
    cost: 1000
  },
  {
    id: 'stealth-emerald',
    name: 'Stealth Emerald',
    subtitle: 'Deep British racing green • Brushed gold trim',
    materialType: 'emerald',
    ledHex: '#10b981',
    accentHex: '#d4af37',
    oledHex: '#34d399',
    previewGradient: 'linear-gradient(135deg, #062c22 0%, #0d5e46 50%, #041d17 100%)',
    cost: 1200
  },
  {
    id: 'solar-plasma',
    name: 'Solar Plasma',
    subtitle: 'Matte volcanic basalt • Animated lava-orange veins',
    materialType: 'plasma',
    ledHex: '#ff5500',
    accentHex: '#f97316',
    oledHex: '#fdba74',
    previewGradient: 'linear-gradient(135deg, #111111 0%, #2b1309 55%, #ea580c 100%)',
    cost: 1500
  }
];

export const VAPOR_COLORS: VaporColor[] = [
  {
    id: 'pure-white',
    name: 'Pure Cloud',
    hex: '#eef4ff',
    rgb: [0.92, 0.95, 1.0],
    cost: 0
  },
  {
    id: 'electric-cyan',
    name: 'Electric Cyan',
    hex: '#00f0ff',
    rgb: [0.12, 0.88, 1.0],
    cost: 0
  },
  {
    id: 'neon-magenta',
    name: 'Neon Magenta',
    hex: '#ff2bd6',
    rgb: [1.0, 0.2, 0.82],
    cost: 0
  },
  {
    id: 'solar-gold',
    name: 'Solar Gold',
    hex: '#ffb830',
    rgb: [1.0, 0.72, 0.18],
    cost: 250
  },
  {
    id: 'toxic-emerald',
    name: 'Toxic Emerald',
    hex: '#10f59b',
    rgb: [0.08, 0.96, 0.56],
    cost: 350
  },
  {
    id: 'chromatic',
    name: 'Chromatic',
    hex: '#ff66cc',
    rgb: [0.5, 0.9, 1.0],
    chromatic: true,
    cost: 500
  }
];

export const TRICKS: TrickMeta[] = [
  {
    id: 'cloud',
    label: 'Cloud Beast',
    shortLabel: 'Cloud',
    description: 'Dense volumetric free-flow vapor plume',
    sparksReward: 2
  },
  {
    id: 'oring',
    label: 'O-Ring Shooter',
    shortLabel: 'O-Ring',
    description: 'Tap or pulse to launch toroidal vortex rings',
    sparksReward: 12
  },
  {
    id: 'double-halo',
    label: 'Double Halo',
    shortLabel: '2× Halo',
    description: 'Twin concentric smoke rings in rapid succession',
    sparksReward: 20
  },
  {
    id: 'tornado',
    label: 'Tornado Vortex',
    shortLabel: 'Tornado',
    description: 'High-vorticity spiraling funnel column',
    sparksReward: 8
  }
];

export function getSkinById(id: string): ModSkin {
  return MOD_SKINS.find((s) => s.id === id) ?? MOD_SKINS[0];
}

export function getVaporColorById(id: string): VaporColor {
  return VAPOR_COLORS.find((c) => c.id === id) ?? VAPOR_COLORS[0];
}
