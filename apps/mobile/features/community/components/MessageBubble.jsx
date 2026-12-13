import { memo, useRef } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { formatMessageTime } from '../utils/chatFormat';
import { getVideoDisplayTitle } from '../utils/videoTitle';
import { isStoryReaction } from '../../social/utils/storyReactions';
import { reactionPill, replyPreviewText } from '../utils/messageActions';
import { getSystemEventChallengeId } from '../utils/systemEvents';
import { splitMentions } from '../../social/utils/mentions';
import AlbumGrid from './AlbumGrid';
import GifBubble from './GifBubble';
import VoiceBubble from './VoiceBubble';
import UserAvatar from './UserAvatar';

const AVATAR = s(38);
const CARD_WIDTH = s(272);
const CARD_MEDIA_HEIGHT = s(190);
const DOUBLE_TAP_MS = 280;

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

/** B2b: @names of group members in gold. `mentionNames` holds lower-case usernames. */
function MessageText({ body, style, mentionNames }) {
  if (!mentionNames || mentionNames.size === 0 || !body.includes('@')) return <Text style={style}>{body}</Text>;
  return (
    <Text style={style}>
      {splitMentions(body).map((part, index) => (
        part.username && mentionNames.has(part.username.toLowerCase())
          ? <Text key={index} style={styles.mention}>{part.text}</Text>
          : <Text key={index}>{part.text}</Text>
      ))}
    </Text>
  );
}

/** B2b: "Weitergeleitet" above forwarded messages (the original sender is not shown). */
function ForwardedLabel() {
  return (
    <View style={styles.forwarded}>
      <Ionicons name="arrow-redo" size={s(12)} color="#B8B0BE" />
      <Text style={styles.forwardedText}>Weitergeleitet</Text>
    </View>
  );
}

/** B2a: quoted message above the text; tap jumps to it. */
function ReplyQuote({ replyTo, mine, currentUserId, onPress }) {
  const ownQuote = replyTo.sender?.id && replyTo.sender.id === currentUserId;
  const name = ownQuote ? 'Du' : (replyTo.sender?.username ? `@${replyTo.sender.username}` : 'Nachricht');
  const jumpable = Boolean(onPress) && !replyTo.deleted && replyTo.available !== false;
  return (
    <Pressable
      onPress={jumpable ? () => onPress(replyTo) : undefined}
      disabled={!jumpable}
      style={[styles.quote, mine ? styles.quoteMine : styles.quoteTheirs]}
      accessibilityRole={jumpable ? 'button' : undefined}
      accessibilityLabel={`Antwort auf ${name}: ${replyPreviewText(replyTo)}`}
    >
      <View style={styles.quoteAccent} />
      <View style={styles.flexShrink}>
        <Text style={styles.quoteName} numberOfLines={1}>{name}</Text>
        <Text style={[styles.quoteText, (replyTo.deleted || replyTo.available === false) && styles.deleted]} numberOfLines={2}>
          {replyPreviewText(replyTo)}
        </Text>
      </View>
    </Pressable>
  );
}

/** B2a: emojis and count under the bubble; tap shows who reacted. */
function ReactionPill({ reactions, mine, onPress }) {
  const pill = reactionPill(reactions);
  if (!pill.total) return null;
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [styles.pill, mine ? styles.pillMine : styles.pillTheirs, pill.mine && styles.pillActive, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`${pill.total} ${pill.total === 1 ? 'Reaktion' : 'Reaktionen'}: ${pill.emojis.join(' ')}`}
    >
      <Text style={styles.pillEmojis}>{pill.emojis.join('')}</Text>
      {pill.total > 1 ? <Text style={styles.pillCount}>{pill.total}</Text> : null}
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
  onPressChallenge,
  onPressAvatar,
  avatarUrl = null,
  receipt = null,
  readLabel = false,
  currentUserId = null,
  highlighted = false,
  onPressQuote,
  onPressReactions,
  onDoubleTap,
  mentionNames = null,
  // B4: photo albums.
  revealedImageIds = null,
  onOpenImage,
  onRevealImage,
  onImageError,
  // B5: voice messages ({ getNext, onStart } for the player).
  voicePlayback = null,
}) {
  const lastTapRef = useRef(0);
  const failed = message.status === 'failed';
  const pending = message.status === 'pending';

  if (message.kind === 'system') {
    // C3: challenge messages carry the challenge and open it on tap.
    const challengeId = getSystemEventChallengeId(message.systemEvent);
    const content = (
      <>
        <Ionicons name={challengeId ? 'trophy-outline' : 'people-outline'} size={s(18)} color={COLORS.gold} />
        <Text style={styles.systemText}>{systemText || 'Gruppe aktualisiert'}</Text>
      </>
    );
    if (challengeId && onPressChallenge) {
      return (
        <Pressable onPress={() => onPressChallenge(challengeId)} style={styles.systemRow} accessibilityRole="button" accessibilityHint="Öffnet die Challenge">
          {content}
        </Pressable>
      );
    }
    return <View style={styles.systemRow}>{content}</View>;
  }

  const isReaction = message.kind === 'story_reply' && isStoryReaction(message.body);
  const storyPreview = message.story?.available ? message.story.preview : null;
  const videoTitle = getVideoDisplayTitle(message.video?.title);
  const isCard = !message.deleted && (message.kind === 'video_share' || message.kind === 'post_share');
  const isAlbum = !message.deleted && message.kind === 'image' && (message.images?.length ?? 0) > 0;
  const isVoice = !message.deleted && message.kind === 'voice' && Boolean(message.voice);
  const isGif = !message.deleted && message.kind === 'gif' && Boolean(message.gif);
  const time = pending ? 'Wird gesendet …' : formatMessageTime(message.createdAt);
  const quote = message.replyTo && !message.deleted
    ? <ReplyQuote replyTo={message.replyTo} mine={mine} currentUserId={currentUserId} onPress={onPressQuote} />
    : null;

  // Failed: tap retries. Otherwise a double tap reacts with ❤️ (B2a).
  const handlePress = () => {
    if (failed) {
      onPressFailed?.(message);
      return;
    }
    if (!onDoubleTap) return;
    const now = Date.now();
    if (now - lastTapRef.current < DOUBLE_TAP_MS) {
      lastTapRef.current = 0;
      onDoubleTap(message);
    } else {
      lastTapRef.current = now;
    }
  };

  const meta = (
    <View style={styles.meta}>
      {failed ? (
        <Text style={styles.failedText}>Nicht gesendet · tippen zum Wiederholen</Text>
      ) : (
        <Text style={styles.time}>{message.edited ? `Bearbeitet · ${time}` : time}</Text>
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
  if (isAlbum) {
    body = (
      <View>
        <AlbumGrid
          images={message.images}
          revealedIds={revealedImageIds}
          revealAll={mine}
          upload={pending ? message.upload ?? null : null}
          onOpen={failed ? () => onPressFailed?.(message) : pending ? undefined : (index) => onOpenImage?.(message, index)}
          onReveal={onRevealImage}
          onLongPress={onLongPress ? () => onLongPress(message) : undefined}
          onImageError={onImageError ? () => onImageError(message) : undefined}
        />
        {!message.caption ? <View style={styles.albumMeta}>{meta}</View> : null}
      </View>
    );
  } else if (message.deleted) {
    body = <Text style={[styles.body, styles.deleted]}>Nachricht gelöscht</Text>;
  } else if (isVoice) {
    body = <VoiceBubble message={message} mine={mine} playback={voicePlayback} onPressFailed={onPressFailed} onLongPress={onLongPress} meta={meta} />;
  } else if (isGif) {
    body = <GifBubble message={message} onPressFailed={onPressFailed} onLongPress={onLongPress} meta={meta} />;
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
  } else if (message.kind === 'text' && message.note) {
    // B7: answer to a note, with the note as it was then.
    body = (
      <View style={styles.storyBlock} accessibilityLabel={`Antwort auf die Notiz „${message.note.body}“`}>
        <View style={styles.quoteBar} />
        <View style={styles.flexShrink}>
          <Text style={styles.storyLabel}>
            {mine ? 'Du hast auf die Notiz geantwortet' : message.note.userId === currentUserId ? 'Antwort auf deine Notiz' : 'Antwort auf eine Notiz'}
          </Text>
          <View style={styles.noteQuote}>
            <Text style={styles.noteQuoteText} numberOfLines={3}>{message.note.body}</Text>
          </View>
        </View>
      </View>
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

  // B4: photos show their caption (body is only the fallback text for older builds).
  // B5/B6: voice messages and GIFs have no text (body is the fallback for older builds).
  const textBody = isVoice || isGif ? null : (message.kind === 'image' && isAlbum ? message.caption : message.body);
  const text = !message.deleted && textBody
    ? <MessageText body={textBody} style={[styles.body, isReaction && styles.reaction]} mentionNames={mentionNames} />
    : null;
  const forwarded = message.forwarded && !message.deleted ? <ForwardedLabel /> : null;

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
          onPress={failed || onDoubleTap ? handlePress : undefined}
          delayLongPress={350}
          style={isCard
            ? [styles.cardWrap, highlighted && styles.cardHighlighted]
            : isGif
            ? [styles.gifWrap, mine ? styles.gifWrapMine : null, highlighted && styles.cardHighlighted]
            : [styles.bubble, mine ? styles.bubbleMine : styles.bubbleTheirs, isAlbum && styles.albumBubble, failed && styles.bubbleFailed, highlighted && styles.bubbleHighlighted]}
        >
          {isGif ? (
            forwarded || quote ? <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleTheirs, styles.gifQuote]}>{forwarded}{quote}</View> : null
          ) : (
            <>
              {forwarded}
              {isCard ? null : quote}
            </>
          )}
          {body}
          {isCard ? (
            <>
              {text || quote ? <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleTheirs, styles.cardText]}>{quote}{text}</View> : null}
              <View style={styles.cardMeta}>{meta}</View>
            </>
          ) : isAlbum ? (
            text ? <View style={[styles.textRow, styles.albumCaption]}>{text}{meta}</View> : null
          ) : isVoice || isGif ? null : (
            // Time right next to the last line; it wraps below when the text fills the line.
            <View style={styles.textRow}>
              {text}
              {meta}
            </View>
          )}
        </Pressable>
        {!message.deleted && message.reactions?.length ? (
          <ReactionPill reactions={message.reactions} mine={mine} onPress={onPressReactions ? () => onPressReactions(message) : undefined} />
        ) : null}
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
  albumBubble: {
    paddingHorizontal: s(4),
    paddingTop: sv(4),
    paddingBottom: sv(4),
    borderRadius: s(18),
  },
  albumCaption: {
    justifyContent: 'flex-start',
    paddingHorizontal: s(8),
    paddingTop: sv(6),
    paddingBottom: sv(2),
    maxWidth: s(240),
  },
  albumMeta: {
    position: 'absolute',
    right: s(6),
    bottom: s(6),
    paddingHorizontal: s(8),
    paddingVertical: sv(2),
    borderRadius: s(10),
    backgroundColor: 'rgba(10,6,12,0.6)',
  },
  bubbleFailed: {
    borderColor: 'rgba(255,122,122,0.55)',
  },
  bubbleHighlighted: {
    borderColor: COLORS.gold,
    backgroundColor: '#4A2D44',
  },
  cardHighlighted: {
    opacity: 0.75,
  },
  // B2b
  mention: { color: COLORS.gold, fontWeight: '700' },
  forwarded: { flexDirection: 'row', alignItems: 'center', marginBottom: sv(4) },
  forwardedText: { color: '#B8B0BE', fontSize: sf(12.5), fontStyle: 'italic', marginLeft: s(4) },
  // B2a: quote inside the bubble
  quote: {
    flexDirection: 'row',
    borderRadius: s(10),
    paddingVertical: sv(6),
    paddingRight: s(10),
    marginBottom: sv(6),
    overflow: 'hidden',
  },
  quoteMine: { backgroundColor: 'rgba(0,0,0,0.22)' },
  quoteTheirs: { backgroundColor: 'rgba(255,255,255,0.06)' },
  quoteAccent: { width: 3, alignSelf: 'stretch', backgroundColor: COLORS.gold, marginRight: s(8), borderRadius: 2 },
  quoteName: { color: COLORS.gold, fontSize: sf(13), fontWeight: '700' },
  quoteText: { color: '#D8D0DD', fontSize: sf(14), lineHeight: sf(19), marginTop: sv(1) },
  // B2a: reaction pill
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: -sv(8),
    paddingHorizontal: s(7),
    paddingVertical: sv(2),
    borderRadius: s(12),
    borderWidth: 1,
    borderColor: 'rgba(196,170,214,0.22)',
    backgroundColor: '#24182B',
  },
  pillMine: { marginRight: s(10) },
  pillTheirs: { marginLeft: s(10) },
  pillActive: { borderColor: 'rgba(231,201,138,0.6)' },
  pillEmojis: { fontSize: sf(14), lineHeight: sf(19) },
  pillCount: { color: '#E6E0EA', fontSize: sf(12.5), fontWeight: '600', marginLeft: s(4) },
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
  // B6: GIFs and stickers stand without a bubble frame.
  gifWrap: { alignItems: 'flex-start' },
  gifWrapMine: { alignItems: 'flex-end' },
  gifQuote: { marginBottom: sv(4) },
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
  noteQuote: {
    alignSelf: 'flex-start',
    paddingHorizontal: s(12),
    paddingVertical: sv(6),
    borderRadius: s(14),
    borderWidth: 1,
    borderColor: 'rgba(231,201,138,0.45)',
    backgroundColor: '#221829',
  },
  noteQuoteText: { color: '#F2ECF4', fontSize: sf(14), fontWeight: '600' },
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
