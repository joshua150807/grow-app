import { memo, useState } from 'react';
import { Linking, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import UserAvatar from '../../community/components/UserAvatar';
import { RingedAvatar } from '../../community/components/ConversationRow';
import GlowCard from '../../community/components/ui/GlowCard';
import { avatarPreviewProps } from '../utils/avatarPreview';
import { formatRelativeTime } from '../services/postNormalizers';
import { formatCount } from '../utils/followState';
import MediaCarousel from './MediaCarousel';
import MentionText from './MentionText';
import { openProfileById } from '../utils/openProfile';
import { mapsUrl, placeLabel } from '../utils/places';

const CAPTION_PREVIEW = 120;

function ActionIcon({ icon, color = COLORS.textPrimary, label, onPress, size = s(25) }) {
  return (
    <Pressable onPress={onPress} hitSlop={s(8)} style={styles.actionIcon} accessibilityRole="button" accessibilityLabel={label}>
      <Ionicons name={icon} size={size} color={color} />
    </Pressable>
  );
}

// Inset of the framed card (community redesign): screen margin and the gap around the media.
export const FRAMED_SCREEN_INSET = s(16);
const FRAMED_MEDIA_INSET = s(6);

/**
 * Feed variant of the post (community redesign): gold-framed card, author row with handle and
 * time, media with rounded corners inside the frame, counts next to the icons and a gold link
 * to the comments. Same props and behaviour as the plain card.
 */
function FramedPostCard({ post, active, showCommentsLink, onLike, onDoubleTapLike, onComments, onLikers, onShare, onSave, onAuthor, onMore }) {
  const window = useWindowDimensions();
  const [expanded, setExpanded] = useState(false);
  const longCaption = post.caption.length > CAPTION_PREVIEW;
  const caption = expanded || !longCaption ? post.caption : `${post.caption.slice(0, CAPTION_PREVIEW).trimEnd()}…`;
  const isPublished = post.status === 'published';
  const mediaWidth = Math.round(window.width - FRAMED_SCREEN_INSET * 2 - FRAMED_MEDIA_INSET * 2 - 3);
  const showComments = showCommentsLink && isPublished && post.commentsEnabled && post.commentCount > 0;
  const notes = [
    post.editedAt ? 'bearbeitet' : null,
    isPublished && !post.commentsEnabled ? 'Kommentare deaktiviert' : null,
  ].filter(Boolean).join(' · ');

  return (
    <GlowCard seed={post.id} style={framed.card}>
      <View style={framed.header}>
        <Pressable onPress={() => onAuthor?.(post)} {...avatarPreviewProps(post.author.avatarUrl, post.author.username)} style={styles.author} accessibilityRole="button" accessibilityLabel={`Profil von ${post.author.username}`}>
          <RingedAvatar uri={post.author.avatarUrl} username={post.author.username} size={s(48)} />
          <View style={framed.authorText}>
            <Text style={framed.name} numberOfLines={1}>{post.author.username}</Text>
            <Text style={framed.handle} numberOfLines={1}>@{post.author.username} · {formatRelativeTime(post.createdAt)}</Text>
          </View>
        </Pressable>
        {onMore ? (
          <Pressable onPress={() => onMore(post)} hitSlop={s(10)} style={styles.more} accessibilityRole="button" accessibilityLabel="Optionen">
            <Ionicons name="ellipsis-horizontal" size={s(24)} color="#EDE7F0" />
          </Pressable>
        ) : null}
      </View>

      {!isPublished ? (
        <View style={styles.reviewBanner}>
          <Ionicons name="time-outline" size={s(15)} color={COLORS.gold} />
          <Text style={styles.reviewText}>Wird geprüft – nur du siehst diesen Beitrag gerade.</Text>
        </View>
      ) : null}

      <View style={framed.media}>
        <MediaCarousel
          media={post.media}
          width={mediaWidth}
          active={active}
          tags={post.tags}
          music={post.music}
          musicKey={`post-${post.id}`}
          onTagPress={(tag) => { void openProfileById(tag.userId); }}
          onDoubleTap={isPublished ? () => onDoubleTapLike?.(post) : undefined}
        />
      </View>

      {isPublished ? (
        <View style={framed.actions}>
          <View style={framed.actionGroup}>
            <ActionIcon
              icon={post.likedByMe ? 'heart' : 'heart-outline'}
              color={post.likedByMe ? COLORS.errorLight : '#F4EFF6'}
              label={post.likedByMe ? 'Gefällt mir nicht mehr' : 'Gefällt mir'}
              onPress={() => onLike?.(post)}
              size={s(28)}
            />
            {post.likeCount > 0 ? (
              <Pressable onPress={() => onLikers?.(post)} hitSlop={s(6)} accessibilityRole="button" accessibilityLabel={`${post.likeCount} „Gefällt mir“-Angaben ansehen`}>
                <Text style={framed.count}>{formatCount(post.likeCount)}</Text>
              </Pressable>
            ) : null}
          </View>
          {post.commentsEnabled ? (
            <View style={framed.actionGroup}>
              <ActionIcon icon="chatbubble-outline" color="#F4EFF6" label="Kommentieren" onPress={() => onComments?.(post)} size={s(27)} />
              {post.commentCount > 0 ? <Text style={framed.count}>{formatCount(post.commentCount)}</Text> : null}
            </View>
          ) : null}
          {onShare ? <ActionIcon icon="arrow-redo-outline" color="#F4EFF6" label="Senden" onPress={() => onShare(post)} size={s(27)} /> : null}
          <View style={framed.spacer} />
          {onSave && post.canSave ? (
            <ActionIcon
              icon={post.savedByMe ? 'bookmark' : 'bookmark-outline'}
              color={post.savedByMe ? COLORS.gold : '#F4EFF6'}
              label={post.savedByMe ? 'Nicht mehr speichern' : 'Speichern'}
              onPress={() => onSave(post)}
              size={s(26)}
            />
          ) : null}
        </View>
      ) : null}

      <View style={framed.body}>
        {post.caption ? (
          <Text style={framed.caption}>
            <Text style={framed.captionName} onPress={() => onAuthor?.(post)}>{post.author.username} </Text>
            <MentionText text={caption} />
            {longCaption && !expanded ? <Text style={styles.moreText} onPress={() => setExpanded(true)}> mehr</Text> : null}
          </Text>
        ) : null}
        {notes ? <Text style={framed.notes}>{notes}</Text> : null}
        {showComments && post.commentPreview?.length ? (
          <Pressable onPress={() => onComments?.(post)} style={framed.preview} accessibilityRole="button" accessibilityLabel="Kommentare ansehen">
            {post.commentPreview.map((comment) => (
              <Text key={comment.id} style={framed.previewLine} numberOfLines={2}>
                <Text style={framed.previewName}>{comment.author.username} </Text>
                {comment.body}
              </Text>
            ))}
          </Pressable>
        ) : null}
      </View>

      {showComments ? (
        <Pressable onPress={() => onComments?.(post)} style={framed.commentsLink} accessibilityRole="button">
          <Text style={framed.commentsText}>
            {post.commentCount === 1 ? '1 Kommentar ansehen' : `Alle ${formatCount(post.commentCount)} Kommentare ansehen`}
          </Text>
          <Ionicons name="chevron-forward" size={s(16)} color={COLORS.gold} />
        </Pressable>
      ) : null}
    </GlowCard>
  );
}

/**
 * One post like on other platforms: author row, media, actions (like, comment, send), likes,
 * caption with "mehr", comments link and time. Purely presentational; actions come from props.
 */
function PostCard({
  post,
  active = true,
  framed = false,
  showCommentsLink = true,
  onLike,
  onDoubleTapLike,
  onComments,
  onLikers,
  onShare,
  onSave,
  onAuthor,
  onMore,
}) {
  const [expanded, setExpanded] = useState(false);
  if (framed) {
    return (
      <FramedPostCard
        post={post}
        active={active}
        showCommentsLink={showCommentsLink}
        onLike={onLike}
        onDoubleTapLike={onDoubleTapLike}
        onComments={onComments}
        onLikers={onLikers}
        onShare={onShare}
        onSave={onSave}
        onAuthor={onAuthor}
        onMore={onMore}
      />
    );
  }
  const longCaption = post.caption.length > CAPTION_PREVIEW;
  const caption = expanded || !longCaption ? post.caption : `${post.caption.slice(0, CAPTION_PREVIEW).trimEnd()}…`;
  const isPublished = post.status === 'published';

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Pressable onPress={() => onAuthor?.(post)} {...avatarPreviewProps(post.author.avatarUrl, post.author.username)} style={styles.author} accessibilityRole="button">
          <UserAvatar uri={post.author.avatarUrl} username={post.author.username} size={s(34)} />
          <View style={styles.authorText}>
            <Text style={styles.username} numberOfLines={1}>{post.author.username}</Text>
            {post.location ? (
              <Text
                style={styles.location}
                numberOfLines={1}
                onPress={() => { Linking.openURL(mapsUrl(post.location, Platform.OS)).catch(() => null); }}
                accessibilityRole="link"
                accessibilityLabel={`Standort ${placeLabel(post.location)} in Karten öffnen`}
              >
                {placeLabel(post.location)}
              </Text>
            ) : null}
          </View>
        </Pressable>
        {onMore ? (
          <Pressable onPress={() => onMore(post)} hitSlop={s(10)} style={styles.more} accessibilityRole="button" accessibilityLabel="Optionen">
            <Ionicons name="ellipsis-horizontal" size={s(20)} color={COLORS.textSecondary} />
          </Pressable>
        ) : null}
      </View>

      {!isPublished ? (
        <View style={styles.reviewBanner}>
          <Ionicons name="time-outline" size={s(15)} color={COLORS.gold} />
          <Text style={styles.reviewText}>Wird geprüft – nur du siehst diesen Beitrag gerade.</Text>
        </View>
      ) : null}

      <MediaCarousel
        media={post.media}
        active={active}
        tags={post.tags}
        music={post.music}
        musicKey={`post-${post.id}`}
        onTagPress={(tag) => { void openProfileById(tag.userId); }}
        onDoubleTap={isPublished ? () => onDoubleTapLike?.(post) : undefined}
      />

      {isPublished ? (
        <View style={styles.actions}>
          <ActionIcon
            icon={post.likedByMe ? 'heart' : 'heart-outline'}
            color={post.likedByMe ? COLORS.errorLight : COLORS.textPrimary}
            label={post.likedByMe ? 'Gefällt mir nicht mehr' : 'Gefällt mir'}
            onPress={() => onLike?.(post)}
          />
          {post.commentsEnabled ? <ActionIcon icon="chatbubble-outline" label="Kommentieren" onPress={() => onComments?.(post)} /> : null}
          {onShare ? <ActionIcon icon="paper-plane-outline" label="Senden" onPress={() => onShare(post)} /> : null}
          <View style={framed.spacer} />
          {onSave && post.canSave ? (
            <ActionIcon
              icon={post.savedByMe ? 'bookmark' : 'bookmark-outline'}
              color={post.savedByMe ? COLORS.gold : COLORS.textPrimary}
              label={post.savedByMe ? 'Nicht mehr speichern' : 'Speichern'}
              onPress={() => onSave(post)}
            />
          ) : null}
        </View>
      ) : null}

      <View style={styles.body}>
        {isPublished && post.likeCount > 0 ? (
          <Pressable onPress={() => onLikers?.(post)} accessibilityRole="button">
            <Text style={styles.likes}>{post.likeCount === 1 ? '1 „Gefällt mir“' : `${formatCount(post.likeCount)} „Gefällt mir“-Angaben`}</Text>
          </Pressable>
        ) : null}
        {post.caption ? (
          <Text style={styles.caption}>
            <Text style={styles.captionName} onPress={() => onAuthor?.(post)}>{post.author.username} </Text>
            <MentionText text={caption} />
            {longCaption && !expanded ? <Text style={styles.moreText} onPress={() => setExpanded(true)}> mehr</Text> : null}
          </Text>
        ) : null}
        {showCommentsLink && isPublished && post.commentsEnabled && post.commentCount > 0 ? (
          <Pressable onPress={() => onComments?.(post)} accessibilityRole="button">
            <Text style={styles.commentsLink}>
              {post.commentCount === 1 ? '1 Kommentar ansehen' : `Alle ${formatCount(post.commentCount)} Kommentare ansehen`}
            </Text>
          </Pressable>
        ) : null}
        <Text style={styles.time}>
          {formatRelativeTime(post.createdAt)}
          {post.editedAt ? ' · bearbeitet' : ''}
          {isPublished && !post.commentsEnabled ? ' · Kommentare deaktiviert' : ''}
        </Text>
      </View>
    </View>
  );
}

export default memo(PostCard);

const styles = StyleSheet.create({
  card: { marginBottom: sv(18) },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: s(12), paddingVertical: sv(8) },
  author: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  authorText: { flexShrink: 1, marginLeft: s(10) },
  username: { color: COLORS.textPrimary, fontSize: sf(14), fontWeight: '800' },
  location: { color: COLORS.textSecondary, fontSize: sf(12), marginTop: sv(1) },
  more: { width: 40, height: 40, alignItems: 'flex-end', justifyContent: 'center' },
  reviewBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: s(12),
    marginBottom: sv(8),
    paddingHorizontal: s(10),
    paddingVertical: sv(6),
    borderRadius: s(10),
    backgroundColor: 'rgba(231,201,138,0.10)',
  },
  reviewText: { marginLeft: s(6), color: COLORS.textSecondary, fontSize: sf(12), fontWeight: '600', flexShrink: 1 },
  actions: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: s(8), paddingTop: sv(6) },
  actionIcon: { paddingHorizontal: s(6), paddingVertical: sv(4) },
  body: { paddingHorizontal: s(14), paddingTop: sv(4) },
  likes: { color: COLORS.textPrimary, fontSize: sf(13), fontWeight: '800', marginBottom: sv(4) },
  caption: { color: COLORS.textSecondary, fontSize: sf(14), lineHeight: sf(20) },
  captionName: { color: COLORS.textPrimary, fontWeight: '800' },
  moreText: { color: COLORS.textDim },
  commentsLink: { color: COLORS.textDim, fontSize: sf(13), marginTop: sv(4) },
  time: { color: COLORS.textFaint, fontSize: sf(11), marginTop: sv(4) },
});

const framed = StyleSheet.create({
  card: { marginHorizontal: FRAMED_SCREEN_INSET, marginBottom: sv(16) },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: s(14), paddingTop: sv(14), paddingBottom: sv(10) },
  authorText: { flex: 1, marginLeft: s(12) },
  name: { color: COLORS.white, fontSize: sf(18), fontWeight: '700' },
  handle: { color: '#BDB6C2', fontSize: sf(14), marginTop: sv(2) },
  media: { marginHorizontal: FRAMED_MEDIA_INSET, borderRadius: s(14), overflow: 'hidden', backgroundColor: '#000' },
  actions: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: s(10), paddingTop: sv(10) },
  actionGroup: { flexDirection: 'row', alignItems: 'center', marginRight: s(18) },
  spacer: { flex: 1 },
  preview: { marginTop: sv(8), gap: sv(3) },
  previewLine: { color: '#E6E0EA', fontSize: sf(14), lineHeight: sf(20) },
  previewName: { color: COLORS.textPrimary, fontWeight: '700' },
  count: { color: '#F4EFF6', fontSize: sf(16), marginLeft: s(2) },
  body: { paddingHorizontal: s(16), paddingTop: sv(6), paddingBottom: sv(12) },
  caption: { color: '#E6E0EA', fontSize: sf(16), lineHeight: sf(22) },
  captionName: { color: COLORS.gold, fontWeight: '700' },
  notes: { color: COLORS.textFaint, fontSize: sf(12), marginTop: sv(4) },
  commentsLink: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: s(16),
    paddingVertical: sv(12),
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.08)',
    gap: s(6),
  },
  commentsText: { color: COLORS.gold, fontSize: sf(15), fontWeight: '500' },
});
