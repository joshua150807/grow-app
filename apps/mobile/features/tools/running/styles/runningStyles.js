import { StyleSheet } from 'react-native';

import { COLORS } from '../../../../constants/colors';
import { s, sv, sf } from '../../../../constants/layout';

const cardBase = {
  borderWidth: 1,
  borderColor: COLORS.goldBorder,
  backgroundColor: 'rgba(12,10,14,0.78)',
  borderRadius: s(16),
  padding: s(16),
  marginBottom: sv(14),
};

export const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  backgroundImage: {
    opacity: 1,
  },
  pageOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.52)',
  },
  topBar: {
    position: 'absolute',
    top: sv(64),
    left: s(16),
    right: s(20),
    zIndex: 10,
    flexDirection: 'row',
    alignItems: 'center',
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(4),
  },
  backText: {
    color: COLORS.softGold,
    fontSize: sf(16),
    fontWeight: '600',
  },
  content: {
    paddingTop: sv(130),
    paddingHorizontal: s(20),
    paddingBottom: sv(120),
  },
  header: {
    alignItems: 'center',
    marginBottom: sv(24),
  },
  title: {
    color: COLORS.paleGold,
    fontSize: sf(28),
    fontWeight: '800',
    letterSpacing: 3,
  },
  subtitle: {
    color: COLORS.textSecondary,
    fontSize: sf(13),
    textAlign: 'center',
    marginTop: sv(8),
  },
  weekCard: {
    ...cardBase,
  },
  weekLabel: {
    color: COLORS.mutedGold,
    fontSize: sf(11),
    fontWeight: '800',
    letterSpacing: 2,
    marginBottom: sv(10),
  },
  weekRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  weekStat: {
    flex: 1,
    alignItems: 'center',
  },
  weekValue: {
    color: COLORS.paleGold,
    fontSize: sf(20),
    fontWeight: '800',
  },
  weekStatLabel: {
    color: COLORS.textDim,
    fontSize: sf(11),
    marginTop: sv(2),
  },
  card: {
    ...cardBase,
    gap: sv(10),
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(8),
    flexShrink: 1,
  },
  cardTitle: {
    color: COLORS.paleGold,
    fontSize: sf(16),
    fontWeight: '800',
    flexShrink: 1,
  },
  cardText: {
    color: COLORS.textSecondary,
    fontSize: sf(13),
    lineHeight: sf(19),
  },
  hintText: {
    color: COLORS.textDim,
    fontSize: sf(12),
    lineHeight: sf(17),
    textAlign: 'center',
  },
  appPickerRow: {
    gap: s(8),
    paddingVertical: sv(2),
  },
  appChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(6),
    height: sv(36),
    paddingHorizontal: s(12),
    borderRadius: s(18),
    borderWidth: 1,
    borderColor: COLORS.goldBorder,
    backgroundColor: 'rgba(5,5,8,0.6)',
  },
  appChipActive: {
    backgroundColor: COLORS.gold,
    borderColor: COLORS.gold,
  },
  appChipText: {
    color: COLORS.softGold,
    fontSize: sf(12),
    fontWeight: '700',
  },
  appChipTextActive: {
    color: COLORS.black,
  },
  primaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: s(8),
    height: sv(50),
    borderRadius: s(14),
    backgroundColor: COLORS.gold,
  },
  primaryButtonText: {
    color: COLORS.black,
    fontSize: sf(15),
    fontWeight: '800',
  },
  secondaryButton: {
    alignItems: 'center',
    justifyContent: 'center',
    height: sv(44),
    borderRadius: s(12),
    borderWidth: 1,
    borderColor: COLORS.goldBorderLight,
  },
  secondaryButtonText: {
    color: COLORS.softGold,
    fontSize: sf(14),
    fontWeight: '700',
  },
  linkedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: s(8),
  },
  syncButton: {
    width: s(38),
    height: s(38),
    borderRadius: s(19),
    borderWidth: 1,
    borderColor: COLORS.goldBorderLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  linkButton: {
    alignSelf: 'flex-start',
  },
  linkButtonText: {
    color: COLORS.mutedGold,
    fontSize: sf(12),
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(8),
    backgroundColor: 'rgba(180,30,30,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(220,50,50,0.3)',
    borderRadius: s(10),
    paddingHorizontal: s(12),
    paddingVertical: sv(10),
    marginBottom: sv(14),
  },
  errorBannerText: {
    color: COLORS.errorLight,
    fontSize: sf(13),
    fontWeight: '500',
    flex: 1,
  },
  sectionTitle: {
    color: COLORS.paleGold,
    fontSize: sf(16),
    fontWeight: '700',
    letterSpacing: 2,
    marginTop: sv(10),
    marginBottom: sv(12),
  },
  list: {
    gap: sv(10),
  },
  plannedCard: {
    borderColor: COLORS.goldBorderLight,
    backgroundColor: 'rgba(30,24,12,0.82)',
  },
  plannedLabel: {
    color: COLORS.mutedGold,
    fontSize: sf(11),
    fontWeight: '800',
    letterSpacing: 2,
  },
  candidateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(10),
    borderWidth: 1,
    borderColor: COLORS.goldBorder,
    borderRadius: s(12),
    paddingHorizontal: s(12),
    paddingVertical: sv(10),
    backgroundColor: 'rgba(5,5,8,0.5)',
  },
  candidateBody: {
    flex: 1,
  },
  candidateTitle: {
    color: COLORS.paleGold,
    fontSize: sf(14),
    fontWeight: '700',
  },
  candidateMeta: {
    color: COLORS.textDim,
    fontSize: sf(12),
    marginTop: sv(2),
  },
  candidateAction: {
    color: COLORS.gold,
    fontSize: sf(13),
    fontWeight: '800',
  },
  inlineError: {
    color: COLORS.errorLight,
    fontSize: sf(13),
  },
  runBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(4),
    alignSelf: 'flex-start',
  },
  runBadgeText: {
    color: COLORS.mutedGold,
    fontSize: sf(11),
    fontWeight: '700',
  },
  runItem: {
    flexDirection: 'row',
    gap: s(12),
    borderWidth: 1,
    borderColor: COLORS.toolsCardBorder,
    backgroundColor: 'rgba(12,10,14,0.78)',
    borderRadius: s(14),
    padding: s(12),
  },
  runIcon: {
    width: s(38),
    height: s(38),
    borderRadius: s(19),
    backgroundColor: 'rgba(231,201,138,0.10)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  runBody: {
    flex: 1,
    gap: sv(8),
  },
  runHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: s(8),
  },
  runDate: {
    color: COLORS.paleGold,
    fontSize: sf(14),
    fontWeight: '700',
  },
  runSource: {
    color: COLORS.textDim,
    fontSize: sf(11),
    flexShrink: 1,
  },
  runStatsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  runStat: {
    flex: 1,
  },
  runStatValue: {
    color: COLORS.textSecondary,
    fontSize: sf(14),
    fontWeight: '700',
  },
  runStatLabel: {
    color: COLORS.textFaint,
    fontSize: sf(10),
    marginTop: sv(1),
  },
});
