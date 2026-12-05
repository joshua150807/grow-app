import { COLORS } from '../../../../constants/colors';

// Gemeinsame Farbwerte für das Empfehlungen-Tool (Dark/Gold mit violettem Akzent).
export const REC_THEME = {
  gold: COLORS.toolsGold ?? COLORS.gold,
  softGold: COLORS.softGold,
  text: COLORS.toolsText ?? COLORS.textPrimary,
  textMuted: COLORS.toolsTextMuted ?? COLORS.textMuted,
  textDim: COLORS.toolsTextDim ?? COLORS.textDim,
  black: COLORS.black,

  lavender: '#B9A6F2',
  pillBg: 'rgba(124,92,214,0.22)',
  pillBorder: 'rgba(185,166,242,0.32)',
  pillText: '#D9CCFF',

  panel: 'rgba(12, 9, 16, 0.86)',
  panelSoft: 'rgba(255,241,210,0.045)',
  border: COLORS.toolsCardBorder ?? COLORS.borderDeep,
  borderGold: 'rgba(231,201,138,0.26)',
  borderGoldStrong: 'rgba(231,201,138,0.5)',
  goldWash: 'rgba(231,201,138,0.10)',
  goldGlow: 'rgba(231,201,138,0.07)',
};
