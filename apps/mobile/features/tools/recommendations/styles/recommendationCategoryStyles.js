import { StyleSheet } from 'react-native';

import { COLORS } from '../../../../constants/colors';
import { SCREEN, s, sv, sf } from '../../../../constants/layout';
import { REC_THEME } from './recommendationTheme';

const SIDE_PADDING = s(18);

export const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  topBar: {
    paddingTop: sv(52),
    paddingHorizontal: SIDE_PADDING,
    paddingBottom: sv(6),
    flexDirection: 'row',
    alignItems: 'center',
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(3),
  },
  backText: {
    color: REC_THEME.softGold,
    fontSize: sf(14),
    fontWeight: '800',
  },
  listContent: {
    paddingHorizontal: SIDE_PADDING,
    paddingTop: sv(10),
    paddingBottom: sv(120),
  },
  kicker: {
    color: REC_THEME.gold,
    fontSize: sf(11.5),
    fontWeight: '900',
    letterSpacing: 2,
    marginBottom: sv(8),
  },
  title: {
    color: REC_THEME.text,
    fontSize: sf(SCREEN.isSmall ? 28 : 32),
    fontWeight: '900',
    letterSpacing: -0.7,
  },
  subtitle: {
    color: REC_THEME.textMuted,
    fontSize: sf(13.5),
    lineHeight: sf(20),
    marginTop: sv(6),
  },
  curatedBadge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(6),
    paddingHorizontal: s(12),
    paddingVertical: sv(7),
    borderRadius: 999,
    backgroundColor: REC_THEME.goldWash,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: REC_THEME.borderGold,
    marginTop: sv(14),
  },
  curatedBadgeText: {
    color: REC_THEME.text,
    fontSize: sf(12),
    fontWeight: '900',
  },
  chipsScroll: {
    marginTop: sv(20),
    marginHorizontal: -SIDE_PADDING,
  },
  chipsRow: {
    paddingHorizontal: SIDE_PADDING,
    gap: s(8),
  },
  chip: {
    minWidth: s(76),
    alignItems: 'center',
    paddingVertical: sv(10),
    paddingHorizontal: s(10),
    borderRadius: s(16),
    backgroundColor: REC_THEME.panel,
    borderWidth: 1,
    borderColor: REC_THEME.border,
    gap: sv(3),
  },
  chipActive: {
    borderColor: REC_THEME.borderGoldStrong,
    backgroundColor: 'rgba(231,201,138,0.08)',
  },
  chipLabel: {
    color: REC_THEME.textMuted,
    fontSize: sf(12.5),
    fontWeight: '800',
  },
  chipLabelActive: {
    color: REC_THEME.text,
  },
  chipCount: {
    color: REC_THEME.textDim,
    fontSize: sf(11),
    fontWeight: '800',
  },
  topicScroll: {
    marginTop: sv(12),
    marginHorizontal: -SIDE_PADDING,
  },
  topicRow: {
    paddingHorizontal: SIDE_PADDING,
    gap: s(7),
  },
  topicChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(5),
    paddingVertical: sv(7),
    paddingHorizontal: s(11),
    borderRadius: s(999),
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,241,210,0.16)',
    backgroundColor: 'rgba(255,255,255,0.03)',
  },
  topicChipActive: {
    borderColor: REC_THEME.borderGoldStrong,
    backgroundColor: 'rgba(231,201,138,0.12)',
  },
  topicChipLabel: {
    color: REC_THEME.textMuted,
    fontSize: sf(12),
    fontWeight: '800',
  },
  topicChipLabelActive: {
    color: REC_THEME.text,
  },
  topicChipCount: {
    color: REC_THEME.textDim,
    fontSize: sf(11),
    fontWeight: '800',
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: s(8),
    marginTop: sv(22),
    marginBottom: sv(12),
  },
  sectionTitle: {
    color: REC_THEME.text,
    fontSize: sf(17),
    fontWeight: '900',
  },
  sortButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(4),
  },
  sortLabel: {
    color: REC_THEME.textDim,
    fontSize: sf(12),
    fontWeight: '700',
  },
  sortValue: {
    color: REC_THEME.text,
    fontWeight: '900',
  },
});
