import { memo } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { formatMessageTime } from '../utils/chatFormat';
import { getVideoDisplayTitle } from '../utils/videoTitle';
import { isStoryReaction } from '../../social/utils/storyReactions';
import UserAvatar from './UserAvatar';

const AVATAR = s(38);
const CARD_WIDTH = s(272);
const CARD_MEDIA_HEIGHT = s(190);

// Dark fade at the bottom of a card image, so the title stays readable.
function BottomFade() {
  return (
    <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <LinearGradient id="mbfade" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0.45" stopColor="#000000" stopOpacity="0" />
          <Stop offset="1" stopColor="#000000" stopOpacity="0.78" />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="100%" height="100%" fill="url(#mbfade)" />
    </Svg>
  );
}

function Chip({ icon, label }) {
  return (
    <View style={styles.chip}>
      <Ionicons name={icon} size={s(15)} color={COLORS.softGold} />
      <Text style={styles.chipText}>{label}</Text>
    </View>
  );
}

/** Seed (shared feed video) and post previews: gold-framed card with image and a link row. */
function MediaCard({ chip, imageUrl, overline, title, linkLabel, onPress, unavailableIcon, unavailableText, play = false, multi = false }) {
  const available = Boolean(onPress);
  return (
    <Pressable
      onPress={onPress}
      disabled={!available}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
      accessibilityRole={available ? 'button' : undefined}
      accessibilityLabel={available ? linkLabel : unavailableText}
    >
      {available ? (
        <>
          <View style={styles.cardMedia}>
            {imageUrl ? <Image source={{ uri: imageUrl }} style={styles.cardImage} resizeMode="cover" /> : <View style={styles.cardImageEmpty} />}
            <BottomFade />
            <View style={styles.cardChipRow}><Chip icon={chip.icon} label={chip.label} /></View>
            {multi ? <Ionicons name="copy" size={s(16)} color={COLORS.white} style={styles.cardMulti} /> : null}
            {play ? (
              <View style={styles.playWrap} pointerEvents="none">
                <View style={styles.play}>
                  <Ionicons name="play" size={s(26)} color={COLORS.white} style={styles.playIcon} />
                </View>
              </View>
            ) : null}
            <View style={styles.cardCaption}>
              {overline ? <Text style={styles.cardOverline} numberOfLines={1}>{overline}</Text> : null}
              {title ? <Text style={styles.cardTitle} numberOfLines={2}>{title}</Text> : null}
            </View>
          </View>
          <View style={styles.cardLink}>
            <Text style={styles.cardLinkText}>{linkLabel}</Text>
            <Ionicons name="chevron-forward" size={s(18)} color={COLORS.gold} />
          </View>
        </>
      ) : (
        <View style={styles.cardUnavailable}>
          <Ionicons name={unavailableIcon} size={s(20)} color={COLORS.softGold} />
          <Text style={styles.cardUnavailableText}>{unavailableText}</Text>
        </View>
      )}
    </Pressable>
  );
}

function MessageBubble({
  message,
  mine,
  showSender,
  showAvatar = false,
  showName = true,
  systemText,
  onLongPress,
  onPressFailed,
  onPressVideo,
  onPressPost,
  onPressStory,
  onPressAvatar,
  avatarUrl = null,
  receipt = null,
  readLabel = false,
}) {
  const failed = message.status === 'failed';
  const pending = message.status === 'pending';

  if (message.kind === 'system') {
    return (
      <View style={styles.systemRow}>
        <Ionicons name="people-outline" size={s(18)} color={COLORS.gold} />
        <Text style={styles.systemText}>{systemText || 'Gruppe aktualisiert'}</Text>
      </View>
    );
  }

  const isReaction = message.kind === 'story_reply' && isStoryReaction(message.body);
  const storyPreview = message.story?.available ? message.story.preview : null;
  const videoTitle = getVideoDisplayTitle(message.video?.title);
  const isCard = !message.deleted && (message.kind === 'video_share' || message.kind === 'post_share');
  const time = pending ? 'Wird gesendet …' : formatMessageTime(message.createdAt);

  const meta = (
    <View style={styles.meta}>
      {failed ? (
        <Text style={styles.failedText}>Nicht gesendet · tippen zum Wiederholen</Text>
      ) : (
        <Text style={styles.time}>{time}</Text>
      )}
      {pending ? <Ionicons name="time-outline" size={s(12)} color={COLORS.textFaint} /> : null}
      {/* B1: ✓ sent, ✓✓ gold read (own messages only). */}
      {mine && receipt ? (
        <Ionicons
          name={receipt === 'read' ? 'checkmark-done' : 'checkmark'}
          size={s(15)}
          color={receipt === 'read' ? COLORS.gold : '#B8B0BE'}
          accessibilityLabel={receipt === 'read' ? 'Gelesen' : 'Gesendet'}
        />
      ) : null}
      {failed ? <Ionicons name="alert-circle" size={s(13)} color={COLORS.errorLight} /> : null}
    </View>
  );

  let body;
  if (message.deleted) {
    body = <Text style={[styles.body, styles.deleted]}>Nachricht gelöscht</Text>;
  } else if (message.kind === 'video_share') {
    body = (
      <MediaCard
        chip={{ icon: 'leaf-outline', label: 'SEED' }}
        imageUrl={message.video?.thumbnailUrl}
        title={videoTitle}
        linkLabel="Seed ansehen"
        play
        onPress={message.video?.available ? () => onPressVideo?.(message) : null}
        unavailableIcon="videocam-off-outline"
        unavailableText="Seed nicht mehr verfügbar"
      />
    );
  } else if (message.kind === 'post_share') {
    const preview = message.post?.available ? message.post.preview : null;
    body = (
      <MediaCard
        chip={{ icon: 'images-outline', label: 'BEITRAG' }}
        imageUrl={preview?.thumbUrl}
        overline={preview?.username ? `@${preview.username}` : null}
        title={preview?.caption || null}
        linkLabel="Beitrag ansehen"
        multi={(preview?.mediaCount ?? 1) > 1}
        onPress={preview ? () => onPressPost?.(message) : null}
        unavailableIcon="lock-closed-outline"
        unavailableText="Beitrag nicht verfügbar"
      />
    );
  } else if (message.kind === 'story_reply') {
    // S18a: the story above the reply, like a quote. Tappable while it still runs.
    body = (
      <Pressable
        onPress={storyPreview?.isActive ? () => onPressStory?.(message) : undefined}
        style={styles.storyBlock}
        accessibilityRole={storyPreview?.isActive ? 'button' : undefined}
        accessibilityLabel={storyPreview ? 'Moment ansehen' : 'Moment nicht mehr verfügbar'}
      >
        <View style={styles.quoteBar} />
        <View style={styles.flexShrink}>
          <Text style={styles.storyLabel}>
            {isReaction
              ? (mine ? 'Du hast auf die Story reagiert' : 'Hat auf deine Story reagiert')
              : (mine ? 'Du hast auf die Story geantwortet' : 'Hat auf deine Story geantwortet')}
          </Text>
          {storyPreview?.thumbUrl ? (
            <View style={styles.storyThumbWrap}>
              <Image source={{ uri: storyPreview.thumbUrl }} style={styles.cardImage} resizeMode="cover" />
              {storyPreview.mediaKind === 'video' ? (
                <Ionicons name="play" size={s(16)} color={COLORS.white} style={styles.cardMulti} />
              ) : null}
              {!storyPreview.isActive ? <View style={styles.storyExpired} /> : null}
            </View>
          ) : (
            <Text style={styles.storyGone}>Story nicht mehr verfügbar</Text>
          )}
        </View>
      </Pressable>
    );
  }

  const text = !message.deleted && message.body
    ? <Text style={[styles.body, isReaction && styles.reaction]}>{message.body}</Text>
    : null;

  const sender = showSender && !mine && showName && message.sender?.username
    ? <Text style={styles.sender}>{message.sender.username}</Text>
    : null;

  return (
    <View style={[styles.row, mine ? styles.rowMine : styles.rowTheirs, showName ? styles.rowFirst : null]}>
      {!mine ? (
        <View style={styles.avatarSlot}>
          {showAvatar ? (
            <Pressable onPress={onPressAvatar ? () => onPressAvatar(message) : undefined} disabled={!onPressAvatar} accessibilityLabel={`Profil von ${message.sender?.username ?? ''}`}>
              <View style={styles.avatarRing}>
                <UserAvatar uri={avatarUrl ?? message.sender?.avatarUrl ?? null} username={message.sender?.username} size={AVATAR} />
              </View>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      <View style={[styles.column, mine ? styles.columnMine : null]}>
        {sender}
        <Pressable
          onLongPress={onLongPress ? () => onLongPress(message) : undefined}
          onPress={failed ? () => onPressFailed?.(message) : undefined}
          delayLongPress={350}
          style={isCard ? styles.cardWrap : [styles.bubble, mine ? styles.bubbleMine : styles.bubbleTheirs, failed && styles.bubbleFailed]}
        >
          {body}
          {isCard ? (
            <>
              {text ? <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleTheirs, styles.cardText]}>{text}</View> : null}
              <View style={styles.cardMeta}>{meta}</View>
            </>
          ) : (
            // Time right next to the last line; it wraps below when the text fills the line.
            <View style={styles.textRow}>
              {text}
              {meta}
            </View>
          )}
        </Pressable>
        {mine && readLabel ? <Text style={styles.readLabel}>Gelesen</Text> : null}
      </View>
    </View>
  );
}

export default memo(MessageBubble);

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    marginTop: sv(4),
    paddingHorizontal: s(14),
  },
  rowFirst: {
    marginTop: sv(12),
  },
  rowMine: { justifyContent: 'flex-end' },
  rowTheirs: { justifyContent: 'flex-start' },
  avatarSlot: {
    width: AVATAR + s(4),
    marginRight: s(8),
  },
  avatarRing: {
    width: AVATAR + s(4),
    height: AVATAR + s(4),
    borderRadius: (AVATAR + s(4)) / 2,
    borderWidth: 1,
    borderColor: 'rgba(231,201,138,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  column: {
    maxWidth: '78%',
    alignItems: 'flex-start',
  },
  columnMine: {
    alignItems: 'flex-end',
  },
  sender: {
    color: '#EDE7F0',
    fontSize: sf(15),
    fontWeight: '700',
    marginBottom: sv(4),
    marginLeft: s(4),
  },
  bubble: {
    borderRadius: s(18),
    paddingHorizontal: s(14),
    paddingTop: sv(9),
    paddingBottom: sv(7),
    borderWidth: 1,
  },
  bubbleMine: {
    backgroundColor: '#3A2340',
    borderColor: 'rgba(231,201,138,0.55)',
    borderBottomRightRadius: s(6),
  },
  bubbleTheirs: {
    backgroundColor: '#1E1424',
    borderColor: 'rgba(196,170,214,0.16)',
    borderBottomLeftRadius: s(6),
  },
  bubbleFailed: {
    borderColor: 'rgba(255,122,122,0.55)',
  },
  body: {
    flexShrink: 1,
    color: '#F4EFF6',
    fontSize: sf(16.5),
    lineHeight: sf(23),
  },
  deleted: {
    color: COLORS.textDim,
    fontStyle: 'italic',
  },
  reaction: { fontSize: sf(40), lineHeight: sf(48) },
  textRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-end',
    justifyContent: 'flex-end',
  },
  meta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    marginLeft: 'auto',
    paddingLeft: s(10),
    marginTop: sv(2),
  },
  time: {
    color: '#B8B0BE',
    fontSize: sf(12.5),
    marginRight: s(4),
  },
  readLabel: {
    color: COLORS.softGold,
    fontSize: sf(12.5),
    marginTop: sv(4),
    marginRight: s(4),
  },
  failedText: {
    color: COLORS.errorLight,
    fontSize: sf(11),
    marginRight: s(4),
  },
  // Cards (Seed, Beitrag)
  cardWrap: {
    alignItems: 'flex-end',
  },
  card: {
    width: CARD_WIDTH,
    borderRadius: s(18),
    borderWidth: 1.2,
    borderColor: 'rgba(231,201,138,0.6)',
    backgroundColor: '#140D18',
    overflow: 'hidden',
  },
  pressed: { opacity: 0.88 },
  cardMedia: {
    height: CARD_MEDIA_HEIGHT,
    backgroundColor: COLORS.darkCard2,
  },
  cardImage: { width: '100%', height: '100%' },
  cardImageEmpty: { flex: 1, backgroundColor: '#1E1424' },
  cardChipRow: { position: 'absolute', top: s(12), left: s(12) },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: s(10),
    paddingVertical: sv(5),
    borderRadius: s(10),
    backgroundColor: 'rgba(10,8,12,0.72)',
    borderWidth: 1,
    borderColor: 'rgba(231,201,138,0.35)',
  },
  chipText: { color: '#F4EFF6', fontSize: sf(13), fontWeight: '600', marginLeft: s(6), letterSpacing: 0.6 },
  cardMulti: { position: 'absolute', top: s(14), right: s(14) },
  playWrap: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  play: {
    width: s(58),
    height: s(58),
    borderRadius: s(29),
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(20,14,22,0.55)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.35)',
  },
  playIcon: { marginLeft: s(3) },
  cardCaption: { position: 'absolute', left: s(14), right: s(14), bottom: sv(12) },
  cardOverline: { color: '#E6E0EA', fontSize: sf(14) },
  cardTitle: { color: COLORS.white, fontSize: sf(18), fontWeight: '800', marginTop: sv(2) },
  cardLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: s(14),
    paddingVertical: sv(12),
    borderTopWidth: 1,
    borderTopColor: 'rgba(231,201,138,0.22)',
  },
  cardLinkText: { color: COLORS.gold, fontSize: sf(16), fontWeight: '600' },
  cardUnavailable: { flexDirection: 'row', alignItems: 'center', padding: s(14) },
  cardUnavailableText: { color: COLORS.softGold, fontSize: sf(14), fontWeight: '600', marginLeft: s(8), flexShrink: 1 },
  cardText: { marginTop: sv(6), alignSelf: 'stretch' },
  cardMeta: { marginTop: sv(4), marginRight: s(4) },
  // Story replies
  storyBlock: { flexDirection: 'row', marginBottom: sv(6) },
  quoteBar: { width: 2, borderRadius: 1, backgroundColor: COLORS.gold, marginRight: s(10) },
  flexShrink: { flexShrink: 1 },
  storyLabel: { color: COLORS.gold, fontSize: sf(13), marginBottom: sv(6) },
  storyGone: { color: '#B8B0BE', fontSize: sf(14) },
  storyThumbWrap: {
    width: s(110),
    height: s(196),
    borderRadius: s(12),
    overflow: 'hidden',
    backgroundColor: COLORS.darkCard2,
  },
  storyExpired: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.45)' },
  // System messages
  systemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: sv(10),
    paddingHorizontal: s(24),
  },
  systemText: {
    color: '#E6E0EA',
    fontSize: sf(15),
    textAlign: 'center',
    marginLeft: s(8),
    flexShrink: 1,
  },
});
