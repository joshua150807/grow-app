import { StyleSheet } from 'react-native';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';

// Bottom padding so lists clear the floating tab bar.
export const TAB_BAR_CLEARANCE = sv(120);

export const communityStyles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    paddingHorizontal: s(16),
    paddingBottom: TAB_BAR_CLEARANCE,
  },
  contentNoTabBar: {
    paddingHorizontal: s(16),
    paddingBottom: sv(40),
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: s(12),
    paddingTop: sv(6),
    paddingBottom: sv(8),
    minHeight: sv(48),
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: sv(6),
    paddingRight: s(10),
  },
  backText: {
    color: COLORS.softGold,
    fontSize: sf(15),
    fontWeight: '600',
    marginLeft: s(2),
  },
  topBarAction: {
    width: s(40),
    height: s(40),
    borderRadius: s(20),
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: COLORS.goldBorder,
    backgroundColor: 'rgba(231,201,138,0.06)',
  },
  header: {
    marginTop: sv(6),
    marginBottom: sv(18),
  },
  title: {
    color: COLORS.textPrimary,
    fontSize: sf(26),
    fontWeight: '900',
    letterSpacing: 1.2,
  },
  subtitle: {
    color: COLORS.textDim,
    fontSize: sf(13),
    marginTop: sv(4),
    lineHeight: sf(19),
  },
  sectionTitle: {
    color: COLORS.mutedGold,
    fontSize: sf(12),
    fontWeight: '800',
    letterSpacing: 1.4,
    marginTop: sv(14),
    marginBottom: sv(10),
  },
  card: {
    borderRadius: s(16),
    borderWidth: 1,
    borderColor: COLORS.toolsCardBorder,
    backgroundColor: COLORS.toolsCard,
    paddingHorizontal: s(14),
    paddingVertical: sv(12),
    marginBottom: sv(10),
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  rowText: {
    flex: 1,
    marginLeft: s(12),
  },
  rowTitle: {
    color: COLORS.white,
    fontSize: sf(15),
    fontWeight: '700',
  },
  rowSubtitle: {
    color: COLORS.textDim,
    fontSize: sf(12),
    marginTop: sv(2),
  },
  pillButton: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: sv(34),
    paddingHorizontal: s(12),
    borderRadius: s(17),
    backgroundColor: COLORS.gold,
    marginLeft: s(8),
  },
  pillButtonText: {
    color: COLORS.background,
    fontSize: sf(13),
    fontWeight: '800',
    marginLeft: s(4),
  },
  pillButtonSecondary: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: COLORS.goldBorderLight,
  },
  pillButtonSecondaryText: {
    color: COLORS.softGold,
  },
  pillButtonDisabled: {
    opacity: 0.55,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: s(12),
    borderWidth: 1,
    borderColor: 'rgba(255,122,122,0.25)',
    backgroundColor: 'rgba(212,106,106,0.08)',
    paddingHorizontal: s(12),
    paddingVertical: sv(10),
    marginBottom: sv(12),
  },
  errorBannerText: {
    flex: 1,
    color: COLORS.errorLight,
    fontSize: sf(13),
    marginHorizontal: s(8),
  },
  badge: {
    minWidth: s(22),
    height: s(22),
    borderRadius: s(11),
    paddingHorizontal: s(6),
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.gold,
  },
  badgeText: {
    color: COLORS.background,
    fontSize: sf(12),
    fontWeight: '900',
  },
  input: {
    flex: 1,
    color: COLORS.white,
    fontSize: sf(16),
    paddingVertical: sv(12),
    marginLeft: s(8),
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: s(14),
    borderWidth: 1,
    borderColor: COLORS.goldBorder,
    backgroundColor: COLORS.toolsCardSoft,
    paddingHorizontal: s(12),
    marginBottom: sv(10),
  },
  pressed: {
    opacity: 0.82,
  },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: sv(14),
    marginTop: sv(8),
  },
  linkText: {
    color: COLORS.textDim,
    fontSize: sf(13),
    fontWeight: '600',
    marginLeft: s(6),
  },
  hint: {
    color: COLORS.textDim,
    fontSize: sf(12),
    marginBottom: sv(12),
    marginLeft: s(4),
  },
});
