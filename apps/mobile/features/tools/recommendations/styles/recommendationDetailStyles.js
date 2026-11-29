import { StyleSheet } from 'react-native';

import { s, sv, sf } from '../../../../constants/layout';
import { REC_THEME } from './recommendationTheme';

export const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  backdropPress: {
    ...StyleSheet.absoluteFillObject,
  },
  sheet: {
    maxHeight: '88%',
    backgroundColor: '#0B0810',
    borderTopLeftRadius: s(28),
    borderTopRightRadius: s(28),
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: REC_THEME.borderGold,
    paddingTop: sv(8),
  },
  handle: {
    alignSelf: 'center',
    width: s(40),
    height: sv(4),
    borderRadius: 2,
    backgroundColor: 'rgba(255,241,210,0.22)',
    marginBottom: sv(6),
  },
  sheetContent: {
    paddingHorizontal: s(20),
    paddingTop: sv(8),
    paddingBottom: sv(36),
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: sv(16),
  },
  typePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(5),
    paddingHorizontal: s(9),
    paddingVertical: sv(4),
    borderRadius: s(7),
    backgroundColor: REC_THEME.pillBg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: REC_THEME.pillBorder,
  },
  typePillText: {
    color: REC_THEME.pillText,
    fontSize: sf(11),
    fontWeight: '900',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  introRow: {
    flexDirection: 'row',
    gap: s(16),
  },
  introText: {
    flex: 1,
    justifyContent: 'center',
  },
  title: {
    color: REC_THEME.text,
    fontSize: sf(24),
    fontWeight: '900',
    letterSpacing: -0.4,
  },
  originalTitle: {
    color: REC_THEME.textDim,
    fontSize: sf(12.5),
    fontWeight: '700',
    fontStyle: 'italic',
    marginTop: sv(3),
  },
  creator: {
    color: REC_THEME.lavender,
    fontSize: sf(14),
    fontWeight: '800',
    marginTop: sv(4),
  },
  scoreWrap: {
    marginTop: sv(12),
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: s(6),
    marginTop: sv(16),
  },
  whyCard: {
    marginTop: sv(18),
    padding: s(14),
    borderRadius: s(16),
    backgroundColor: REC_THEME.goldWash,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: REC_THEME.borderGold,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(6),
    marginBottom: sv(6),
  },
  sectionTitle: {
    color: REC_THEME.text,
    fontSize: sf(14.5),
    fontWeight: '900',
  },
  sectionTitlePlain: {
    color: REC_THEME.text,
    fontSize: sf(14.5),
    fontWeight: '900',
    marginTop: sv(18),
    marginBottom: sv(6),
  },
  bodyText: {
    color: REC_THEME.textMuted,
    fontSize: sf(13.5),
    lineHeight: sf(20.5),
  },
  primaryButton: {
    height: sv(52),
    borderRadius: s(18),
    backgroundColor: REC_THEME.gold,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: s(8),
    marginTop: sv(24),
  },
  primaryButtonText: {
    color: REC_THEME.black,
    fontSize: sf(14),
    fontWeight: '900',
  },
  secondaryButton: {
    height: sv(48),
    borderRadius: s(18),
    borderWidth: 1,
    borderColor: REC_THEME.borderGold,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: s(8),
    marginTop: sv(10),
  },
  secondaryButtonActive: {
    backgroundColor: REC_THEME.goldWash,
    borderColor: REC_THEME.borderGoldStrong,
  },
  secondaryButtonText: {
    color: REC_THEME.gold,
    fontSize: sf(13.5),
    fontWeight: '900',
  },
});
