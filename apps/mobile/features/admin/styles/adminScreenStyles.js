import { StyleSheet } from 'react-native';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';

/** Shared look of the admin screens (header, sections, cards, errors). */
export const adminStyles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  content: { paddingHorizontal: s(20), paddingTop: sv(56), paddingBottom: sv(40) },
  header: { flexDirection: 'row', gap: s(14), alignItems: 'flex-start', marginBottom: sv(20) },
  backSpacer: { width: s(42), height: s(42) },
  headerTextBox: { flex: 1 },
  topLabel: { color: COLORS.softGold, fontSize: sf(11), fontWeight: '800', letterSpacing: 1.3, marginBottom: sv(4) },
  title: { color: COLORS.white, fontSize: sf(26), fontWeight: '900' },
  subtitle: { color: COLORS.textSecondary, fontSize: sf(14), lineHeight: sf(20), marginTop: sv(6) },
  card: {
    borderRadius: s(18), borderWidth: 1, borderColor: COLORS.goldBorder, backgroundColor: 'rgba(255,255,255,0.04)',
    padding: s(14), marginBottom: sv(12),
  },
  cardPressed: { opacity: 0.75 },
  sectionTitle: { color: COLORS.white, fontSize: sf(17), fontWeight: '800', marginTop: sv(8), marginBottom: sv(10) },
  muted: { color: COLORS.textSecondary, fontSize: sf(13), lineHeight: sf(18) },
  errorBox: {
    borderRadius: s(16), backgroundColor: 'rgba(255,80,80,0.08)', borderWidth: 1, borderColor: 'rgba(255,80,80,0.25)',
    padding: s(14), marginBottom: sv(16),
  },
  errorText: { color: COLORS.white, fontSize: sf(14), marginBottom: sv(8) },
  retryText: { color: COLORS.softGold, fontSize: sf(14), fontWeight: '800' },
  tileGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: s(10), marginBottom: sv(14) },
  tile: {
    flexGrow: 1, flexBasis: '45%', borderRadius: s(16), borderWidth: 1, borderColor: COLORS.goldBorder,
    backgroundColor: 'rgba(255,255,255,0.04)', paddingVertical: sv(12), paddingHorizontal: s(12),
  },
  tileValue: { color: COLORS.white, fontSize: sf(20), fontWeight: '900' },
  tileLabel: { color: COLORS.textSecondary, fontSize: sf(12), marginTop: sv(2) },
  loadMore: { alignSelf: 'center', paddingVertical: sv(12), paddingHorizontal: s(20) },
  loadMoreText: { color: COLORS.softGold, fontSize: sf(14), fontWeight: '800' },
});
