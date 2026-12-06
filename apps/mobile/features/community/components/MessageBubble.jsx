import { memo } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { formatMessageTime } from '../utils/chatFormat';
import { getVideoDisplayTitle } from '../utils/videoTitle';
import { isStoryReaction } from '../../social/utils/storyReactions';

function MessageBubble({ message, mine, showSender, systemText, onLongPress, onPressFailed, onPressVideo, onPressPost, onPressStory }) {
  const failed = message.status === 'failed';
  const pending = message.status === 'pending';

  if (message.kind === 'system') {
    return (
      <View style={styles.systemRow}>
        <Text style={styles.systemText}>{systemText || 'Gruppe aktualisiert'}</Text>
      </View>
    );
  }

  const hasThumbnail = Boolean(message.video?.available && message.video.thumbnailUrl);
  const isReaction = message.kind === 'story_reply' && isStoryReaction(message.body);
  const storyPreview = message.story?.available ? message.story.preview : null;
  const videoTitle = getVideoDisplayTitle(message.video?.title);

  const content = message.deleted ? (
    <Text style={[styles.body, styles.deleted]}>Nachricht gelöscht</Text>
  ) : message.kind === 'video_share' ? (
    <Pressable
      onPress={message.video?.available ? () => onPressVideo?.(message) : undefined}
      style={styles.videoBlock}
      accessibilityRole="button"
      accessibilityLabel={message.video?.available ? 'Geteiltes Video ansehen' : 'Video nicht mehr verfügbar'}
    >
      {hasThumbnail ? (
        <View style={styles.thumbnailWrap}>
          <Image source={{ uri: message.video.thumbnailUrl }} style={styles.thumbnail} resizeMode="cover" />
          <View style={styles.thumbnailPlay}>
            <Ionicons name="play" size={s(22)} color={COLORS.white} />
          </View>
        </View>
      ) : null}
      {/* Below the thumbnail only a real title is shown; the raw "video1234" names are hidden.
          Without a thumbnail the card stays so the bubble is never empty. */}
      {!hasThumbnail || videoTitle ? (
        <View style={styles.videoCard}>
          <Ionicons name={message.video?.available ? 'play-circle' : 'videocam-off-outline'} size={s(22)} color={COLORS.softGold} />
          <Text style={styles.videoText} numberOfLines={2}>
            {message.video?.available ? videoTitle || 'Video ansehen' : 'Video nicht mehr verfügbar'}
          </Text>
        </View>
      ) : null}
    </Pressable>
  ) : message.kind === 'post_share' ? (
    <Pressable
      onPress={message.post?.available ? () => onPressPost?.(message) : undefined}
      style={styles.videoBlock}
      accessibilityRole="button"
      accessibilityLabel={message.post?.available ? 'Geteilten Beitrag ansehen' : 'Beitrag nicht verfügbar'}
    >
      {message.post?.available && message.post.preview ? (
        <>
          <View style={styles.postHeader}>
            {message.post.preview.avatarUrl ? <Image source={{ uri: message.post.preview.avatarUrl }} style={styles.postAvatar} /> : null}
            <Text style={styles.postAuthor} numberOfLines={1}>{message.post.preview.username}</Text>
          </View>
          {message.post.preview.thumbUrl ? (
            <View style={styles.thumbnailWrap}>
              <Image source={{ uri: message.post.preview.thumbUrl }} style={styles.postThumb} resizeMode="cover" />
              {message.post.preview.mediaCount > 1 ? (
                <Ionicons name="copy" size={s(14)} color={COLORS.white} style={styles.postMulti} />
              ) : null}
            </View>
          ) : null}
          {message.post.preview.caption ? (
            <Text style={styles.postCaption} numberOfLines={2}>{message.post.preview.caption}</Text>
          ) : null}
        </>
      ) : (
        <View style={styles.videoCard}>
          <Ionicons name="lock-closed-outline" size={s(20)} color={COLORS.softGold} />
          <Text style={styles.videoText} numberOfLines={2}>Beitrag nicht verfügbar</Text>
        </View>
      )}
    </Pressable>
  ) : message.kind === 'story_reply' ? (
    // S18a: the story above the reply, like a quote. Tappable while it still runs.
    <Pressable
      onPress={storyPreview?.isActive ? () => onPressStory?.(message) : undefined}
      style={styles.videoBlock}
      accessibilityRole={storyPreview?.isActive ? 'button' : undefined}
      accessibilityLabel={storyPreview ? 'Story ansehen' : 'Story nicht mehr verfügbar'}
    >
      <Text style={styles.storyLabel}>
        {isReaction
          ? (mine ? 'Du hast auf die Story reagiert' : 'Hat auf deine Story reagiert')
          : (mine ? 'Du hast auf die Story geantwortet' : 'Hat auf deine Story geantwortet')}
      </Text>
      {storyPreview?.thumbUrl ? (
        <View style={styles.storyThumbWrap}>
          <Image source={{ uri: storyPreview.thumbUrl }} style={styles.thumbnail} resizeMode="cover" />
          {storyPreview.mediaKind === 'video' ? (
            <Ionicons name="play" size={s(16)} color={COLORS.white} style={styles.postMulti} />
          ) : null}
          {!storyPreview.isActive ? <View style={styles.storyExpired} /> : null}
        </View>
      ) : (
        <View style={styles.videoCard}>
          <Ionicons name="time-outline" size={s(18)} color={COLORS.softGold} />
          <Text style={styles.videoText} numberOfLines={2}>Story nicht mehr verfügbar</Text>
        </View>
      )}
    </Pressable>
  ) : null;

  return (
    <View style={[styles.row, mine ? styles.rowMine : styles.rowTheirs]}>
      <Pressable
        onLongPress={onLongPress ? () => onLongPress(message) : undefined}
        onPress={failed ? () => onPressFailed?.(message) : undefined}
        delayLongPress={350}
        style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleTheirs, failed && styles.bubbleFailed]}
      >
        {showSender && !mine && message.sender?.username ? (
          <Text style={styles.sender}>@{message.sender.username}</Text>
        ) : null}
        {content}
        {!message.deleted && message.body ? <Text style={[styles.body, isReaction && styles.reaction]}>{message.body}</Text> : null}
        <View style={styles.meta}>
          {failed ? (
            <Text style={styles.failedText}>Nicht gesendet · tippen zum Wiederholen</Text>
          ) : (
            <Text style={styles.time}>{pending ? 'Wird gesendet …' : formatMessageTime(message.createdAt)}</Text>
          )}
          {pending ? <Ionicons name="time-outline" size={s(11)} color={COLORS.textFaint} /> : null}
          {failed ? <Ionicons name="alert-circle" size={s(12)} color={COLORS.errorLight} /> : null}
        </View>
      </Pressable>
    </View>
  );
}

export default memo(MessageBubble);

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    marginVertical: sv(3),
    paddingHorizontal: s(12),
  },
  rowMine: {
    justifyContent: 'flex-end',
  },
  rowTheirs: {
    justifyContent: 'flex-start',
  },
  bubble: {
    maxWidth: '80%',
    borderRadius: s(16),
    paddingHorizontal: s(12),
    paddingVertical: sv(8),
    borderWidth: 1,
  },
  bubbleMine: {
    backgroundColor: 'rgba(231,201,138,0.16)',
    borderColor: COLORS.goldBorder,
    borderBottomRightRadius: s(4),
  },
  bubbleTheirs: {
    backgroundColor: COLORS.toolsCard,
    borderColor: COLORS.toolsCardBorder,
    borderBottomLeftRadius: s(4),
  },
  bubbleFailed: {
    borderColor: 'rgba(255,122,122,0.45)',
  },
  sender: {
    color: COLORS.mutedGold,
    fontSize: sf(11),
    fontWeight: '700',
    marginBottom: sv(2),
  },
  body: {
    color: COLORS.white,
    fontSize: sf(15),
    lineHeight: sf(21),
  },
  deleted: {
    color: COLORS.textDim,
    fontStyle: 'italic',
  },
  videoBlock: {
    marginBottom: sv(2),
  },
  postHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: sv(6) },
  postAvatar: { width: s(20), height: s(20), borderRadius: s(10), marginRight: s(6) },
  postAuthor: { color: COLORS.textPrimary, fontSize: sf(13), fontWeight: '800', flexShrink: 1 },
  postThumb: { width: '100%', height: '100%' },
  postMulti: { position: 'absolute', top: s(8), right: s(8) },
  postCaption: { color: COLORS.textSecondary, fontSize: sf(13), marginTop: sv(6), maxWidth: s(180) },
  storyLabel: { color: COLORS.textDim, fontSize: sf(12), marginBottom: sv(6) },
  storyThumbWrap: {
    width: s(110),
    height: s(196),
    borderRadius: s(12),
    overflow: 'hidden',
    backgroundColor: COLORS.darkCard2,
    marginBottom: sv(6),
  },
  storyExpired: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.45)' },
  reaction: { fontSize: sf(40), lineHeight: sf(48) },
  thumbnailWrap: {
    width: s(180),
    height: s(240),
    borderRadius: s(12),
    overflow: 'hidden',
    backgroundColor: COLORS.darkCard2,
    marginBottom: sv(6),
  },
  thumbnail: {
    width: '100%',
    height: '100%',
  },
  thumbnailPlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.25)',
  },
  videoCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: sv(6),
    marginBottom: sv(4),
  },
  videoText: {
    flex: 1,
    color: COLORS.softGold,
    fontSize: sf(14),
    fontWeight: '700',
    marginLeft: s(8),
  },
  meta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    marginTop: sv(3),
  },
  time: {
    color: COLORS.textFaint,
    fontSize: sf(10),
    marginRight: s(4),
  },
  failedText: {
    color: COLORS.errorLight,
    fontSize: sf(10),
    marginRight: s(4),
  },
  systemRow: {
    alignItems: 'center',
    marginVertical: sv(8),
    paddingHorizontal: s(24),
  },
  systemText: {
    color: COLORS.textDim,
    fontSize: sf(12),
    textAlign: 'center',
  },
});
