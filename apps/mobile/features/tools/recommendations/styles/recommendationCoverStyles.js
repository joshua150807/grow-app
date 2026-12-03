import { StyleSheet } from 'react-native';

import { s } from '../../../../constants/layout';

export const styles = StyleSheet.create({
  cover: {
    overflow: 'hidden',
    borderRadius: s(10),
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  glow: {
    position: 'absolute',
    top: '-25%',
    right: '-30%',
  },
  frame: {
    position: 'absolute',
    top: s(5),
    left: s(5),
    right: s(5),
    bottom: s(5),
    borderRadius: s(6),
    borderWidth: StyleSheet.hairlineWidth,
  },
  content: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: s(10),
    paddingVertical: s(12),
  },
  title: {
    fontWeight: '900',
    letterSpacing: -0.2,
  },
  titleCentered: {
    textAlign: 'center',
  },
  meta: {
    fontWeight: '800',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    textAlign: 'center',
  },
  landscapeContent: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: s(12),
    gap: s(8),
  },
  landscapeText: {
    flex: 1,
    gap: s(4),
  },
  playCircle: {
    width: s(34),
    height: s(34),
    borderRadius: s(17),
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.25)',
  },
  durationPill: {
    position: 'absolute',
    right: s(8),
    bottom: s(7),
    paddingHorizontal: s(5),
    paddingVertical: s(2),
    borderRadius: s(4),
    backgroundColor: 'rgba(0,0,0,0.72)',
  },
  durationText: {
    color: '#FFFFFF',
    fontSize: s(9.5),
    fontWeight: '800',
  },
});
