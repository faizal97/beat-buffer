import type { Direction, Grade } from '../types/beatmap';

// ── Color Palette ────────────────────────────────
export const COLORS = {
  // Backgrounds
  bgDeep: '#060612',
  bgSurface: '#0f0f24',
  bgPanel: 'rgba(12, 12, 30, 0.82)',
  bgPanelBorder: 'rgba(100, 140, 255, 0.12)',

  // Accents
  cyan: '#00e5ff',
  magenta: '#ff0066',
  violet: '#8b5cf6',
  gold: '#ffc857',

  // Text
  textPrimary: '#eeeef4',
  textSecondary: '#8888aa',
  textDim: '#44446a',
} as const;

// ── Direction Colors ─────────────────────────────
export const DIRECTION_COLORS: Record<Direction, string> = {
  up: '#00e5ff',
  down: '#ff0066',
  left: '#8b5cf6',
  right: '#ffc857',
};

// ── Grade Colors ─────────────────────────────────
export const GRADE_COLORS: Record<Grade, string> = {
  perfect: '#00ffea',
  great: '#39ff14',
  cool: '#ffd700',
  bad: '#ff6b35',
  miss: '#ff1744',
};

// ── Fonts ────────────────────────────────────────
export const FONTS = {
  display: '"Audiowide", sans-serif',
  ui: '"Chakra Petch", sans-serif',
} as const;

// ── Timing Bar ───────────────────────────────────
export const BAR = {
  width: 640,
  height: 24,
  borderRadius: 12,
  markerSize: 14,
} as const;

// ── Arrows ───────────────────────────────────────
export const ARROW = {
  slotSize: 64,
  gap: 16,
  borderRadius: 12,
} as const;
