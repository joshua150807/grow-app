import { COLORS } from '../../../../constants/colors';

/** Colours of the profile redesign (dark, gold, purple accents). */
export const PROFILE_THEME = {
  background: '#030303',
  name: '#F6E9CC',
  text: '#EFE6D6',
  textSoft: '#CFC5B4',
  textDim: '#9C93A3',
  gold: COLORS.gold,
  goldBright: '#F7DFA3',
  goldMid: '#D9B46A',
  goldDeep: '#8E6A2E',
  goldText: '#E6C88E',
  purple: '#9B3CFF',
  purpleSoft: '#6A1FB8',
  purpleDeep: '#1A0B24',
  cardTop: '#24102F',
  cardBottom: '#120818',
  buttonFill: '#120A10',
  divider: 'rgba(231,201,138,0.16)',
};

/** Gold gradient stops used by rings, frames and the active tab line. */
export const GOLD_STOPS = [
  { offset: '0', color: '#FBE7B5' },
  { offset: '0.35', color: '#D6AE62' },
  { offset: '0.6', color: '#8F6A2C' },
  { offset: '0.85', color: '#E9C985' },
  { offset: '1', color: '#B98D45' },
];
