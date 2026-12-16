import { StyleSheet } from 'react-native';

import { COLORS } from '../../../../constants/colors';
import { SCREEN, s, sv, sf } from '../../../../constants/layout';
import { REC_THEME } from './recommendationTheme';

const SIDE_PADDING = s(18);

// Hintergrundbild (941 x 1672) – Kompass-Mitte liegt bei ca. 50 % / 27 %.
const HERO_IMAGE_WIDTH = s(600);
const HERO_IMAGE_HEIGHT = Math.round(HERO_IMAGE_WIDTH * (1672 / 941));
const COMPASS_TARGET_X = SCREEN.width - s(88);
const COMPASS_TARGET_Y = sv(SCREEN.isSmall ? 150 : 175);

export const FEATURED_CARD_WIDTH = SCREEN.width - SIDE_PADDING * 2;
export const FEATURED_GAP = s(12);

export const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  scrollContent: {
    paddingBottom: sv(120),
  },

  // Top-Bar
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 2,
    paddingTop: sv(52),
    paddingHorizontal: SIDE_PADDING,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(3),
    // Floats over scrolling content, so it gets a subtle backdrop to stay readable.
    paddingVertical: sv(5),
    paddingLeft: s(4),
    paddingRight: s(10),
    borderRadius: s(16),
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  backText: {
    color: REC_THEME.softGold,
    fontSize: sf(14),
    fontWeight: '800',
  },
  topIconButton: {
    width: s(44),
    height: s(44),
    borderRadius: s(22),
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.45)',
    borderWidth: 1,
    borderColor: REC_THEME.borderGoldStrong,
  },

  // Hero
  hero: {
    overflow: 'hidden',
    paddingTop: sv(108),
    paddingBottom: sv(26),
  },
  heroImage: {
    position: 'absolute',
    width: HERO_IMAGE_WIDTH,
    height: HERO_IMAGE_HEIGHT,
    left: COMPASS_TARGET_X - HERO_IMAGE_WIDTH / 2,
    top: COMPASS_TARGET_Y - HERO_IMAGE_HEIGHT * 0.272,
  },
  heroShade: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.28)',
  },
  heroFade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: sv(90),
  },
  heroFadeStep: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  heroContent: {
    paddingHorizontal: SIDE_PADDING,
  },
  kicker: {
    color: REC_THEME.gold,
    fontSize: sf(11.5),
    fontWeight: '900',
    letterSpacing: 2,
    marginBottom: sv(10),
  },
  title: {
    color: REC_THEME.text,
    fontSize: sf(SCREEN.isSmall ? 26 : 30),
    lineHeight: sf(SCREEN.isSmall ? 30 : 35),
    fontWeight: '900',
    letterSpacing: -0.7,
    maxWidth: s(270),
  },
  subtitle: {
    color: REC_THEME.textMuted,
    fontSize: sf(13.5),
    lineHeight: sf(20),
    marginTop: sv(10),
    maxWidth: s(250),
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(14),
    marginTop: sv(20),
  },
  statItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(7),
  },
  statItemPressed: {
    opacity: 0.6,
  },
  statValue: {
    color: REC_THEME.text,
    fontSize: sf(17),
    fontWeight: '900',
  },
  statLabel: {
    color: REC_THEME.textDim,
    fontSize: sf(11),
    fontWeight: '700',
  },
  statDivider: {
    width: StyleSheet.hairlineWidth,
    height: sv(26),
    backgroundColor: 'rgba(255,241,210,0.2)',
  },

  // Kategorie-Kacheln
  tilesScroll: {
    marginBottom: sv(24),
  },
  topicScroll: {
    marginBottom: sv(24),
  },
  topicRow: {
    gap: s(8),
    paddingHorizontal: SIDE_PADDING,
  },
  topicChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(6),
    paddingVertical: sv(9),
    paddingHorizontal: s(13),
    borderRadius: s(999),
    backgroundColor: REC_THEME.panel,
    borderWidth: 1,
    borderColor: REC_THEME.borderGold,
  },
  topicChipLabel: {
    color: REC_THEME.text,
    fontSize: sf(13),
    fontWeight: '800',
  },
  topicChipCount: {
    color: REC_THEME.textDim,
    fontSize: sf(11.5),
    fontWeight: '800',
  },
  tilesRow: {
    gap: s(8),
    paddingHorizontal: SIDE_PADDING,
  },
  tileSlot: {
    width: s(86),
  },
  tile: {
    overflow: 'hidden',
    alignItems: 'center',
    paddingTop: sv(14),
    paddingBottom: sv(10),
    paddingHorizontal: s(6),
    borderRadius: s(18),
    backgroundColor: REC_THEME.panel,
    borderWidth: 1,
    borderColor: REC_THEME.borderGold,
  },
  tileGlow: {
    position: 'absolute',
    top: -s(30),
    width: s(90),
    height: s(90),
    borderRadius: s(45),
    backgroundColor: REC_THEME.goldGlow,
  },
  tileIconWrap: {
    width: s(48),
    height: s(48),
    borderRadius: s(16),
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(231,201,138,0.08)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: REC_THEME.borderGold,
    marginBottom: sv(10),
  },
  tileLabel: {
    color: REC_THEME.gold,
    fontSize: sf(11.5),
    fontWeight: '900',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  tileTagline: {
    color: REC_THEME.textMuted,
    fontSize: sf(10),
    lineHeight: sf(13.5),
    textAlign: 'center',
    marginTop: sv(4),
    minHeight: sf(27),
  },
  tileFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    alignSelf: 'stretch',
    marginTop: sv(8),
    paddingHorizontal: s(2),
  },
  tileCount: {
    color: REC_THEME.textDim,
    fontSize: sf(11),
    fontWeight: '900',
  },
  tileChevron: {
    width: s(20),
    height: s(20),
    borderRadius: s(10),
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: REC_THEME.borderGoldStrong,
  },

  // Heute empfohlen
  featuredSection: {
    marginBottom: sv(26),
  },
  sectionKicker: {
    color: REC_THEME.gold,
    fontSize: sf(12),
    fontWeight: '900',
    letterSpacing: 1.3,
    paddingHorizontal: SIDE_PADDING,
    marginBottom: sv(10),
  },
  featuredList: {
    paddingHorizontal: SIDE_PADDING,
    gap: FEATURED_GAP,
  },
  featuredCard: {
    width: FEATURED_CARD_WIDTH,
    overflow: 'hidden',
    padding: s(15),
    borderRadius: s(22),
    backgroundColor: REC_THEME.panel,
    borderWidth: 1,
    borderColor: REC_THEME.borderGold,
  },
  featuredGlow: {
    position: 'absolute',
    top: -s(60),
    right: -s(50),
    width: s(180),
    height: s(180),
    borderRadius: s(90),
    backgroundColor: REC_THEME.goldGlow,
  },
  featuredTopRow: {
    flexDirection: 'row',
    gap: s(14),
  },
  featuredInfo: {
    flex: 1,
    minWidth: 0,
  },
  featuredTypePill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(4),
    paddingHorizontal: s(8),
    paddingVertical: sv(3),
    borderRadius: s(6),
    backgroundColor: REC_THEME.pillBg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: REC_THEME.pillBorder,
  },
  featuredTypeText: {
    color: REC_THEME.pillText,
    fontSize: sf(10),
    fontWeight: '900',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  featuredTitle: {
    color: REC_THEME.text,
    fontSize: sf(21),
    fontWeight: '900',
    letterSpacing: -0.4,
    marginTop: sv(8),
  },
  featuredCreator: {
    color: REC_THEME.lavender,
    fontSize: sf(13),
    fontWeight: '800',
    marginTop: sv(2),
  },
  featuredTagline: {
    color: REC_THEME.textMuted,
    fontSize: sf(12.5),
    lineHeight: sf(18),
    marginTop: sv(8),
  },
  featuredWhy: {
    marginTop: sv(14),
    paddingTop: sv(12),
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: REC_THEME.borderGold,
  },
  featuredWhyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(6),
    marginBottom: sv(4),
  },
  featuredWhyTitle: {
    color: REC_THEME.text,
    fontSize: sf(13.5),
    fontWeight: '900',
  },
  featuredWhyText: {
    color: REC_THEME.textMuted,
    fontSize: sf(12.5),
    lineHeight: sf(18),
  },
  featuredFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: sv(14),
  },
  featuredSaveButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(7),
    paddingHorizontal: s(16),
    height: sv(44),
    borderRadius: s(14),
    borderWidth: 1,
    borderColor: REC_THEME.borderGoldStrong,
    backgroundColor: 'rgba(0,0,0,0.3)',
  },
  featuredSaveButtonActive: {
    backgroundColor: REC_THEME.gold,
    borderColor: REC_THEME.gold,
  },
  featuredSaveText: {
    color: REC_THEME.gold,
    fontSize: sf(13.5),
    fontWeight: '900',
  },
  featuredSaveTextActive: {
    color: REC_THEME.black,
  },
  dotsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: s(6),
    marginTop: sv(12),
  },
  dot: {
    width: s(6),
    height: s(6),
    borderRadius: s(3),
    backgroundColor: 'rgba(255,241,210,0.22)',
  },
  dotActive: {
    width: s(18),
    backgroundColor: REC_THEME.gold,
  },

  // Hinweis unten
  footerNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(8),
    marginHorizontal: SIDE_PADDING,
    marginTop: sv(4),
    padding: s(14),
    borderRadius: s(16),
    backgroundColor: REC_THEME.panelSoft,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: REC_THEME.border,
  },
  footerNoteText: {
    flex: 1,
    color: REC_THEME.textDim,
    fontSize: sf(12),
    lineHeight: sf(17),
  },
});
