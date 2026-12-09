import { StyleSheet } from 'react-native';

import { COLORS } from '../../../../constants/colors';
import { s, sv, sf } from '../../../../constants/layout';
import { REC_THEME } from './recommendationTheme';

export const styles = StyleSheet.create({
  // Grow Score
  scoreBox: {
    alignSelf: 'flex-start',
    paddingHorizontal: s(10),
    paddingVertical: sv(6),
    borderRadius: s(12),
    backgroundColor: REC_THEME.panelSoft,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: REC_THEME.borderGold,
  },
  scoreLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  scoreInfoIcon: {
    marginLeft: s(4),
  },
  scoreLabel: {
    color: REC_THEME.textMuted,
    fontSize: sf(9),
    fontWeight: '900',
    letterSpacing: 1,
  },
  scoreValue: {
    color: REC_THEME.gold,
    fontSize: sf(19),
    fontWeight: '900',
    marginTop: sv(1),
  },
  scoreMax: {
    color: REC_THEME.textDim,
    fontSize: sf(12),
    fontWeight: '800',
  },
  scoreCompact: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(3),
  },
  scoreCompactText: {
    color: REC_THEME.gold,
    fontSize: sf(11),
    fontWeight: '900',
  },

  // Listenkarte
  listCard: {
    flexDirection: 'row',
    gap: s(13),
    padding: s(13),
    marginBottom: sv(12),
    borderRadius: s(20),
    backgroundColor: REC_THEME.panel,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: REC_THEME.borderGold,
  },
  listCardBody: {
    flex: 1,
    minWidth: 0,
  },
  listCardTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: s(8),
  },
  categoryPill: {
    flexShrink: 1,
    alignSelf: 'flex-start',
    paddingHorizontal: s(8),
    paddingVertical: sv(3),
    borderRadius: s(6),
    backgroundColor: REC_THEME.pillBg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: REC_THEME.pillBorder,
  },
  categoryPillText: {
    color: REC_THEME.pillText,
    fontSize: sf(10),
    fontWeight: '900',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  saveButton: {
    width: s(34),
    height: s(34),
    borderRadius: s(11),
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.35)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: REC_THEME.borderGold,
  },
  saveButtonActive: {
    backgroundColor: REC_THEME.gold,
    borderColor: REC_THEME.gold,
  },
  listCardTitle: {
    color: REC_THEME.text,
    fontSize: sf(18.5),
    fontWeight: '900',
    letterSpacing: -0.3,
    marginTop: sv(6),
  },
  originalTitle: {
    color: REC_THEME.textDim,
    fontSize: sf(11.5),
    fontWeight: '700',
    fontStyle: 'italic',
    marginTop: sv(2),
  },
  listCardCreator: {
    color: REC_THEME.lavender,
    fontSize: sf(13),
    fontWeight: '800',
    marginTop: sv(2),
  },
  listCardScoreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(10),
    marginTop: sv(9),
  },
  completedTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(4),
  },
  completedTagText: {
    color: REC_THEME.gold,
    fontSize: sf(11.5),
    fontWeight: '800',
  },
  listCardTagline: {
    color: REC_THEME.textMuted,
    fontSize: sf(13),
    lineHeight: sf(18.5),
    marginTop: sv(9),
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: s(6),
    marginTop: sv(10),
  },
  metaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(4),
    paddingHorizontal: s(8),
    paddingVertical: sv(5),
    borderRadius: 999,
    backgroundColor: REC_THEME.panelSoft,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,241,210,0.1)',
  },
  metaPillText: {
    color: REC_THEME.textMuted,
    fontSize: sf(11),
    fontWeight: '800',
  },

  // Horizontale Reihe
  rail: {
    marginBottom: sv(22),
  },
  railHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: s(18),
    marginBottom: sv(10),
  },
  railHeading: {
    color: REC_THEME.gold,
    fontSize: sf(12),
    fontWeight: '900',
    letterSpacing: 1.3,
    textTransform: 'uppercase',
  },
  railShowAll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(2),
  },
  railShowAllText: {
    color: REC_THEME.textMuted,
    fontSize: sf(12),
    fontWeight: '700',
  },
  railContent: {
    paddingHorizontal: s(18),
    gap: s(10),
  },
  railItem: {
    gap: sv(6),
  },
  railSavedDot: {
    position: 'absolute',
    top: s(6),
    right: s(6),
    width: s(20),
    height: s(20),
    borderRadius: s(10),
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: REC_THEME.gold,
  },
  railMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: s(6),
  },
  ratingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(6),
    marginTop: sv(7),
  },
  ratingStars: {
    flexDirection: 'row',
    gap: s(1),
  },
  ratingText: {
    color: REC_THEME.textMuted,
    fontSize: sf(11.5),
    fontWeight: '700',
  },
  ratingEmpty: {
    color: REC_THEME.textDim,
    fontSize: sf(11.5),
    fontWeight: '700',
    marginTop: sv(7),
  },
  railTitle: {
    flex: 1,
    color: REC_THEME.text,
    fontSize: sf(11.5),
    fontWeight: '800',
  },
});

export const ratingStyles = StyleSheet.create({
  inputCard: {
    marginTop: sv(18),
    padding: s(14),
    borderRadius: s(16),
    backgroundColor: REC_THEME.panelSoft,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: REC_THEME.border,
  },
  inputHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: sv(10),
  },
  inputTitle: {
    color: REC_THEME.text,
    fontSize: sf(14.5),
    fontWeight: '900',
  },
  inputStars: {
    flexDirection: 'row',
    gap: s(10),
  },
  inputError: {
    color: COLORS.errorLight,
    fontSize: sf(12),
    fontWeight: '700',
    marginTop: sv(8),
  },
  inputHint: {
    color: REC_THEME.textDim,
    fontSize: sf(11.5),
    marginTop: sv(8),
  },
});
