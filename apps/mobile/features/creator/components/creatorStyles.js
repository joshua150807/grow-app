import { StyleSheet } from 'react-native';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';

export const creatorStyles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  content: { paddingHorizontal: s(16), paddingBottom: sv(48) },
  title: { color: COLORS.textPrimary, fontSize: sf(24), fontWeight: '800', marginTop: sv(8) },
  lead: { color: COLORS.textSecondary, fontSize: sf(14), lineHeight: sf(20), marginTop: sv(6) },
  card: {
    backgroundColor: COLORS.darkCard,
    borderRadius: s(16),
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
    padding: s(16),
    marginTop: sv(16),
  },
  cardTitle: { color: COLORS.textPrimary, fontSize: sf(16), fontWeight: '800' },
  cardText: { color: COLORS.textSecondary, fontSize: sf(14), lineHeight: sf(20), marginTop: sv(6) },
  label: { color: COLORS.softGold, fontSize: sf(13), fontWeight: '700', marginTop: sv(16), marginBottom: sv(6) },
  input: {
    backgroundColor: COLORS.backgroundCard,
    borderRadius: s(12),
    borderWidth: 1,
    borderColor: COLORS.borderMid,
    color: COLORS.textPrimary,
    fontSize: sf(15),
    paddingHorizontal: s(12),
    paddingVertical: sv(10),
  },
  multiline: { minHeight: sv(96), textAlignVertical: 'top' },
  counter: { color: COLORS.textDim, fontSize: sf(11), textAlign: 'right', marginTop: sv(4) },
  fieldError: { color: COLORS.errorLight, fontSize: sf(12), marginTop: sv(4) },
  error: { color: COLORS.errorLight, fontSize: sf(14), marginTop: sv(12) },
  checkRow: { flexDirection: 'row', alignItems: 'flex-start', marginTop: sv(14) },
  checkText: { color: COLORS.textSecondary, fontSize: sf(14), lineHeight: sf(20), flex: 1, marginLeft: s(10) },
  link: { color: COLORS.gold, fontWeight: '700' },
  primaryButton: {
    backgroundColor: COLORS.gold,
    borderRadius: s(14),
    paddingVertical: sv(14),
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    marginTop: sv(20),
  },
  primaryButtonText: { color: COLORS.background, fontSize: sf(15), fontWeight: '800' },
  secondaryButton: {
    borderRadius: s(14),
    borderWidth: 1,
    borderColor: COLORS.goldBorder,
    paddingVertical: sv(12),
    alignItems: 'center',
    marginTop: sv(12),
  },
  secondaryButtonText: { color: COLORS.softGold, fontSize: sf(14), fontWeight: '800' },
  disabled: { opacity: 0.5 },
  pill: { alignSelf: 'flex-start', borderRadius: s(10), paddingHorizontal: s(8), paddingVertical: sv(3) },
  pillText: { fontSize: sf(11), fontWeight: '800' },
  sectionTitle: { color: COLORS.textPrimary, fontSize: sf(18), fontWeight: '800', marginTop: sv(28) },
  muted: { color: COLORS.textDim, fontSize: sf(13), marginTop: sv(6) },
});

export const STATUS_TONES = {
  pending: { backgroundColor: 'rgba(212, 175, 55, 0.18)', color: COLORS.gold },
  live: { backgroundColor: 'rgba(76, 175, 80, 0.2)', color: '#8BD48F' },
  rejected: { backgroundColor: 'rgba(229, 83, 83, 0.18)', color: COLORS.errorLight },
  muted: { backgroundColor: 'rgba(255, 255, 255, 0.08)', color: COLORS.textDim },
};
