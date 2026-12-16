import { Platform, StyleSheet } from 'react-native';

import { COLORS } from '../../../../constants/colors';
import { s, sv, sf } from '../../../../constants/layout';

// Leitfragen V2 Palette (schwarz / lila Sternenhimmel / Gold)
export const LEITFRAGEN_COLORS = {
  goldLine: 'rgba(231,201,138,0.62)',
  goldLineSoft: 'rgba(231,201,138,0.34)',
  goldGlow: '#F2C46D',
  purpleCard: 'rgba(28,14,38,0.88)',
  purpleCardDeep: 'rgba(16,9,24,0.92)',
  purplePlaceholder: '#1A0F25',
  buttonFill: 'rgba(34,22,14,0.92)',
  iconCircle: 'rgba(24,14,20,0.95)',
};

const goldGlow = Platform.select({
  ios: {
    shadowColor: LEITFRAGEN_COLORS.goldGlow,
    shadowOpacity: 0.45,
    shadowRadius: s(12),
    shadowOffset: { width: 0, height: 0 },
  },
  android: {
    elevation: 6,
  },
  default: {},
});

const softGlow = Platform.select({
  ios: {
    shadowColor: LEITFRAGEN_COLORS.goldGlow,
    shadowOpacity: 0.18,
    shadowRadius: s(10),
    shadowOffset: { width: 0, height: 0 },
  },
  default: {},
});

export const STEPPER_CIRCLE_SIZE = s(46);
export const STEPPER_ACTIVE_SIZE = s(54);

export const styles = StyleSheet.create({
  // --- Screen-Gerüst ---
  screen: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  background: {
    flex: 1,
  },
  backgroundOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.42)',
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: s(16),
    paddingBottom: sv(24),
  },
  // Platz für die schwebende Tab-Bar (Höhe sv(68)) unter dem Button.
  footer: {
    paddingHorizontal: s(16),
    paddingTop: sv(10),
    paddingBottom: sv(84),
  },
  footerKeyboard: {
    paddingBottom: sv(12),
  },
  centerFill: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // --- Header ---
  header: {
    paddingTop: sv(52),
    paddingHorizontal: s(16),
    paddingBottom: sv(12),
    alignItems: 'center',
  },
  headerBack: {
    position: 'absolute',
    left: s(8),
    top: sv(56),
    zIndex: 2,
  },
  headerBackButton: {
    width: s(44),
    height: s(44),
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerEyebrow: {
    color: COLORS.textDim,
    fontSize: sf(12),
    fontWeight: '600',
    letterSpacing: s(4),
    marginBottom: sv(2),
  },
  headerCounter: {
    color: COLORS.softGold,
    fontSize: sf(15),
    fontWeight: '600',
    marginBottom: sv(2),
  },
  headerTitle: {
    color: COLORS.paleGold,
    fontSize: sf(28),
    fontWeight: '700',
    textAlign: 'center',
    paddingHorizontal: s(40),
  },
  headerSubtitle: {
    color: COLORS.textMuted,
    fontSize: sf(15),
    marginTop: sv(4),
    textAlign: 'center',
  },

  // --- Stepper ---
  stepper: {
    flexDirection: 'row',
    marginTop: sv(6),
    marginBottom: sv(14),
  },
  stepperLine: {
    position: 'absolute',
    left: `${100 / 12}%`,
    right: `${100 / 12}%`,
    top: STEPPER_ACTIVE_SIZE / 2,
    height: 2,
    backgroundColor: LEITFRAGEN_COLORS.goldLine,
  },
  stepperItem: {
    flex: 1,
  },
  stepperPressable: {
    alignItems: 'center',
  },
  stepperCircleWrap: {
    height: STEPPER_ACTIVE_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperCircle: {
    width: STEPPER_CIRCLE_SIZE,
    height: STEPPER_CIRCLE_SIZE,
    borderRadius: STEPPER_CIRCLE_SIZE / 2,
    borderWidth: 1.5,
    borderColor: LEITFRAGEN_COLORS.goldLine,
    backgroundColor: LEITFRAGEN_COLORS.iconCircle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperCircleActive: {
    width: STEPPER_ACTIVE_SIZE,
    height: STEPPER_ACTIVE_SIZE,
    borderRadius: STEPPER_ACTIVE_SIZE / 2,
    borderWidth: 2,
    borderColor: COLORS.warmGold,
    ...goldGlow,
  },
  stepperCheckBadge: {
    position: 'absolute',
    right: -s(3),
    bottom: -s(3),
    width: s(18),
    height: s(18),
    borderRadius: s(9),
    backgroundColor: COLORS.gold,
    borderWidth: 1.5,
    borderColor: COLORS.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperLabel: {
    marginTop: sv(6),
    paddingHorizontal: 1,
    color: COLORS.textSecondary,
    fontSize: sf(10),
    lineHeight: sf(13.5),
    textAlign: 'center',
  },
  stepperLabelActive: {
    color: COLORS.softGold,
    fontWeight: '600',
  },

  // --- Karten ---
  goldCard: {
    borderRadius: s(20),
    borderWidth: 1,
    borderColor: LEITFRAGEN_COLORS.goldLine,
    backgroundColor: LEITFRAGEN_COLORS.purpleCard,
    overflow: 'hidden',
  },
  banner: {
    paddingVertical: sv(16),
    paddingHorizontal: s(16),
    alignItems: 'center',
    marginBottom: sv(14),
    ...softGlow,
  },
  bannerCounter: {
    color: COLORS.softGold,
    fontSize: sf(15),
    fontWeight: '600',
  },
  bannerTitle: {
    color: COLORS.paleGold,
    fontSize: sf(26),
    fontWeight: '700',
    textAlign: 'center',
  },

  // --- Bild / Platzhalter ---
  imageFrame: {
    borderRadius: s(20),
    borderWidth: 1,
    borderColor: LEITFRAGEN_COLORS.goldLine,
    backgroundColor: LEITFRAGEN_COLORS.purplePlaceholder,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  imageFill: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
  },
  placeholderCenter: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeholderIcon: {
    opacity: 0.35,
  },

  // --- Bereichs-Grid (Übersicht) ---
  areaGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: sv(14),
  },
  areaCard: {
    width: '48.5%',
  },
  areaCardPressable: {
    aspectRatio: 0.98,
  },
  areaCardInner: {
    flex: 1,
    justifyContent: 'flex-end',
    alignItems: 'stretch',
  },
  areaCardShade: {
    ...StyleSheet.absoluteFillObject,
    top: '45%',
    backgroundColor: 'rgba(16,8,24,0.55)',
  },
  areaCardTitle: {
    color: COLORS.paleGold,
    fontSize: sf(17),
    fontWeight: '700',
    textAlign: 'center',
    paddingHorizontal: s(8),
    paddingBottom: sv(16),
  },
  areaCardCheck: {
    position: 'absolute',
    top: s(10),
    right: s(10),
    width: s(24),
    height: s(24),
    borderRadius: s(12),
    backgroundColor: COLORS.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  archiveLink: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(6),
    marginTop: sv(20),
    paddingVertical: sv(8),
    paddingHorizontal: s(14),
  },
  archiveLinkText: {
    color: COLORS.textMuted,
    fontSize: sf(14),
    fontWeight: '600',
  },

  // --- Gold-Button ---
  goldButton: {
    height: sv(60),
    borderRadius: sv(30),
    borderWidth: 1.5,
    borderColor: LEITFRAGEN_COLORS.goldLine,
    backgroundColor: LEITFRAGEN_COLORS.buttonFill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: s(10),
    ...goldGlow,
  },
  goldButtonDisabled: {
    opacity: 0.5,
  },
  goldButtonText: {
    color: COLORS.paleGold,
    fontSize: sf(21),
    fontWeight: '700',
  },

  // --- Intro ---
  introCard: {
    paddingVertical: sv(28),
    paddingHorizontal: s(22),
    gap: sv(16),
  },
  introText: {
    color: COLORS.paleGold,
    fontSize: sf(16),
    lineHeight: sf(23),
  },

  // --- Szenario ---
  scenarioImage: {
    height: sv(230),
    marginBottom: sv(18),
  },
  scenarioCard: {
    paddingVertical: sv(20),
    paddingHorizontal: s(18),
  },
  scenarioTitle: {
    color: COLORS.paleGold,
    fontSize: sf(26),
    fontWeight: '700',
    textAlign: 'center',
  },
  scenarioSubtitle: {
    color: COLORS.textMuted,
    fontSize: sf(13.5),
    lineHeight: sf(19),
    textAlign: 'center',
    marginTop: sv(6),
  },
  divider: {
    height: 1,
    backgroundColor: LEITFRAGEN_COLORS.goldLineSoft,
    marginVertical: sv(14),
    marginHorizontal: s(30),
  },
  readAloudButton: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(6),
    marginTop: sv(12),
    paddingVertical: sv(7),
    paddingHorizontal: s(14),
    borderRadius: sv(18),
    borderWidth: 1,
    borderColor: LEITFRAGEN_COLORS.goldLineSoft,
    backgroundColor: LEITFRAGEN_COLORS.buttonFill,
  },
  readAloudButtonActive: {
    borderColor: LEITFRAGEN_COLORS.goldLine,
  },
  readAloudText: {
    color: COLORS.paleGold,
    fontSize: sf(14),
    fontWeight: '600',
  },
  scenarioParagraphs: {
    gap: sv(10),
  },
  scenarioText: {
    color: COLORS.paleGold,
    fontSize: sf(16),
    lineHeight: sf(23),
  },

  // --- Leitfrage ---
  questionCounterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: s(12),
    marginBottom: sv(12),
  },
  questionCounterLine: {
    flex: 1,
    maxWidth: s(70),
    height: 1,
    backgroundColor: LEITFRAGEN_COLORS.goldLineSoft,
  },
  questionCounterText: {
    color: COLORS.softGold,
    fontSize: sf(15),
    fontWeight: '600',
  },
  questionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: sv(140),
    paddingVertical: sv(18),
    paddingHorizontal: s(18),
    marginBottom: sv(14),
    ...softGlow,
  },
  questionTitle: {
    flex: 1,
    color: COLORS.paleGold,
    fontSize: sf(19),
    lineHeight: sf(26),
    fontWeight: '700',
    textAlign: 'center',
  },
  questionImage: {
    width: s(110),
    height: sv(120),
    marginLeft: s(10),
    borderWidth: 0,
    backgroundColor: 'transparent',
  },
  answerCard: {
    paddingTop: sv(14),
    paddingHorizontal: s(16),
    paddingBottom: sv(14),
    marginBottom: sv(14),
    backgroundColor: LEITFRAGEN_COLORS.purpleCardDeep,
  },
  answerInput: {
    minHeight: sv(180),
    color: COLORS.paleGold,
    fontSize: sf(16),
    lineHeight: sf(23),
    textAlignVertical: 'top',
    padding: 0,
  },
  inputModeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: s(14),
    marginTop: sv(12),
  },
  keyboardButton: {
    width: s(52),
    height: s(40),
    borderRadius: s(12),
    borderWidth: 1,
    borderColor: LEITFRAGEN_COLORS.goldLineSoft,
    backgroundColor: 'rgba(10,6,14,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  inputModeDivider: {
    width: 1,
    height: s(26),
    backgroundColor: LEITFRAGEN_COLORS.goldLineSoft,
  },
  dictateButton: {
    height: s(44),
    borderRadius: s(22),
    borderWidth: 1.5,
    borderColor: LEITFRAGEN_COLORS.goldLine,
    backgroundColor: LEITFRAGEN_COLORS.buttonFill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(8),
    paddingHorizontal: s(22),
  },
  dictateButtonActive: {
    borderColor: COLORS.warmGold,
    ...goldGlow,
  },
  dictateText: {
    color: COLORS.paleGold,
    fontSize: sf(16),
    fontWeight: '600',
  },
  dictateError: {
    color: COLORS.errorLight,
    fontSize: sf(13),
    textAlign: 'center',
    marginTop: sv(8),
  },

  // --- Gedankenanstöße ---
  hintsCard: {
    marginBottom: sv(6),
    backgroundColor: LEITFRAGEN_COLORS.purpleCardDeep,
  },
  hintsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(12),
    paddingVertical: sv(16),
    paddingHorizontal: s(16),
  },
  hintsHeaderText: {
    flex: 1,
    color: COLORS.paleGold,
    fontSize: sf(18),
    fontWeight: '600',
  },
  hintsList: {
    borderTopWidth: 1,
    borderTopColor: LEITFRAGEN_COLORS.goldLineSoft,
    paddingHorizontal: s(16),
  },
  hintItem: {
    flexDirection: 'row',
    gap: s(12),
    paddingVertical: sv(12),
  },
  hintItemBorder: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: LEITFRAGEN_COLORS.goldLineSoft,
  },
  hintBullet: {
    width: s(7),
    height: s(7),
    borderRadius: s(4),
    backgroundColor: COLORS.gold,
    marginTop: sf(8),
  },
  hintText: {
    flex: 1,
    color: COLORS.textSecondary,
    fontSize: sf(15),
    lineHeight: sf(21),
  },
  hintLabel: {
    color: COLORS.paleGold,
    fontWeight: '700',
  },

  // --- Abschluss ---
  completionContent: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: s(24),
    paddingBottom: sv(20),
  },
  completionImage: {
    width: s(280),
    height: s(280),
    borderRadius: s(140),
    borderWidth: 2,
    borderColor: COLORS.warmGold,
    marginBottom: sv(30),
    ...goldGlow,
  },
  completionTitle: {
    color: COLORS.paleGold,
    fontSize: sf(32),
    fontWeight: '700',
    textAlign: 'center',
  },
  completionDividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(10),
    marginVertical: sv(12),
  },
  completionDividerLine: {
    width: s(90),
    height: 1,
    backgroundColor: LEITFRAGEN_COLORS.goldLine,
  },
  completionArea: {
    color: COLORS.softGold,
    fontSize: sf(20),
    fontWeight: '600',
    textAlign: 'center',
  },
  completionText: {
    color: COLORS.textMuted,
    fontSize: sf(16),
    lineHeight: sf(23),
    textAlign: 'center',
    marginTop: sv(12),
  },

  // --- Archiv ---
  archiveIntro: {
    color: COLORS.textMuted,
    fontSize: sf(14),
    lineHeight: sf(20),
    textAlign: 'center',
    marginBottom: sv(16),
  },
  archiveCard: {
    paddingVertical: sv(16),
    paddingHorizontal: s(16),
    marginBottom: sv(12),
  },
  archiveQuestion: {
    color: COLORS.paleGold,
    fontSize: sf(16),
    fontWeight: '700',
    marginBottom: sv(8),
  },
  archiveAnswer: {
    color: COLORS.textSecondary,
    fontSize: sf(15),
    lineHeight: sf(21),
  },
  emptyText: {
    color: COLORS.textMuted,
    fontSize: sf(15),
    textAlign: 'center',
    marginTop: sv(30),
  },

  // --- Fehler ---
  errorCard: {
    padding: s(16),
    marginBottom: sv(14),
    alignItems: 'center',
    gap: sv(10),
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(8),
    padding: s(12),
    marginBottom: sv(12),
    borderRadius: s(14),
    borderWidth: 1,
    borderColor: 'rgba(212,106,106,0.4)',
    backgroundColor: 'rgba(40,12,14,0.8)',
  },
  errorText: {
    flex: 1,
    color: COLORS.errorLight,
    fontSize: sf(13),
    lineHeight: sf(18),
  },
  retryText: {
    color: COLORS.softGold,
    fontSize: sf(14),
    fontWeight: '700',
  },

  // --- Sperre (Face ID) ---
  lockLayer: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 10,
  },
  lockContent: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: s(32),
    gap: sv(14),
  },
  lockIconCircle: {
    width: s(88),
    height: s(88),
    borderRadius: s(44),
    borderWidth: 1.5,
    borderColor: LEITFRAGEN_COLORS.goldLine,
    backgroundColor: LEITFRAGEN_COLORS.iconCircle,
    alignItems: 'center',
    justifyContent: 'center',
    ...goldGlow,
  },
  lockTitle: {
    color: COLORS.paleGold,
    fontSize: sf(22),
    fontWeight: '700',
    textAlign: 'center',
  },
  lockText: {
    color: COLORS.textMuted,
    fontSize: sf(15),
    lineHeight: sf(22),
    textAlign: 'center',
  },
  lockError: {
    color: COLORS.errorLight,
    fontSize: sf(13),
    textAlign: 'center',
  },

  // --- Brief an dich ---
  letterLoading: {
    marginTop: sv(40),
  },
  letterPromptCard: {
    paddingVertical: sv(14),
    paddingHorizontal: s(16),
    marginBottom: sv(14),
    gap: sv(8),
  },
  letterPromptTitle: {
    color: COLORS.paleGold,
    fontSize: sf(16),
    fontWeight: '700',
    marginBottom: sv(2),
  },
  letterPromptRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: s(8),
  },
  letterPromptText: {
    flex: 1,
    color: COLORS.textSecondary,
    fontSize: sf(14),
    lineHeight: sf(20),
  },
  letterInput: {
    minHeight: sv(240),
  },
  letterDeliveryCard: {
    paddingVertical: sv(14),
    paddingHorizontal: s(16),
    marginBottom: sv(14),
    gap: sv(10),
  },
  letterOptionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: s(8),
  },
  letterOption: {
    paddingVertical: sv(9),
    paddingHorizontal: s(14),
    borderRadius: sv(18),
    borderWidth: 1,
    borderColor: LEITFRAGEN_COLORS.goldLineSoft,
    backgroundColor: LEITFRAGEN_COLORS.buttonFill,
  },
  letterOptionSelected: {
    borderColor: COLORS.gold,
    backgroundColor: COLORS.gold,
  },
  letterOptionText: {
    color: COLORS.paleGold,
    fontSize: sf(14),
    fontWeight: '600',
  },
  letterOptionTextSelected: {
    color: COLORS.background,
  },
  letterDeliveryHint: {
    color: COLORS.textMuted,
    fontSize: sf(13.5),
    lineHeight: sf(19),
  },
  letterCard: {
    paddingVertical: sv(16),
    paddingHorizontal: s(16),
    marginBottom: sv(12),
    gap: sv(14),
  },
  letterCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(12),
  },
  letterCardTitle: {
    color: COLORS.paleGold,
    fontSize: sf(17),
    fontWeight: '700',
  },
  letterCardMeta: {
    color: COLORS.textMuted,
    fontSize: sf(13.5),
    marginTop: sv(3),
  },
  letterCardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  letterCardButton: {
    paddingVertical: sv(9),
    paddingHorizontal: s(16),
    borderRadius: sv(18),
    borderWidth: 1,
    borderColor: LEITFRAGEN_COLORS.goldLine,
    backgroundColor: LEITFRAGEN_COLORS.buttonFill,
  },
  letterCardButtonText: {
    color: COLORS.paleGold,
    fontSize: sf(14.5),
    fontWeight: '700',
  },
  letterDeleteText: {
    color: COLORS.textDim,
    fontSize: sf(13.5),
    fontWeight: '600',
  },
  letterInfoText: {
    color: COLORS.textMuted,
    fontSize: sf(15),
    lineHeight: sf(22),
    textAlign: 'center',
    marginTop: sv(20),
    paddingHorizontal: s(12),
  },
  letterReadCard: {
    paddingVertical: sv(20),
    paddingHorizontal: s(18),
  },
  letterReadMeta: {
    color: COLORS.textMuted,
    fontSize: sf(13.5),
    textAlign: 'center',
  },
  letterReadBody: {
    color: COLORS.paleGold,
    fontSize: sf(17),
    lineHeight: sf(26),
  },
  letterEntryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(12),
    paddingVertical: sv(14),
    paddingHorizontal: s(16),
    marginTop: sv(16),
  },
  letterEntryTitle: {
    color: COLORS.paleGold,
    fontSize: sf(16),
    fontWeight: '700',
  },
  letterEntryText: {
    color: COLORS.textMuted,
    fontSize: sf(13.5),
    marginTop: sv(2),
  },

  // --- Info-Fenster „Brief an dich“ ---
  letterTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(6),
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: s(8),
    paddingHorizontal: s(40),
  },
  headerTitleInRow: {
    paddingHorizontal: 0,
  },
  infoBackdrop: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: s(22),
    backgroundColor: 'rgba(0,0,0,0.72)',
  },
  infoCard: {
    paddingVertical: sv(22),
    paddingHorizontal: s(20),
    backgroundColor: LEITFRAGEN_COLORS.purpleCardDeep,
  },
  infoTitle: {
    color: COLORS.paleGold,
    fontSize: sf(21),
    fontWeight: '700',
    textAlign: 'center',
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: s(12),
    marginBottom: sv(12),
  },
  infoText: {
    flex: 1,
    color: COLORS.textSecondary,
    fontSize: sf(15),
    lineHeight: sf(21),
  },
  infoButton: {
    marginTop: sv(8),
  },
});
