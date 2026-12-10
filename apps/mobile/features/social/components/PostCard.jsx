import { memo, useState } from 'react';
import { Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import UserAvatar from '../../community/components/UserAvatar';
import { avatarPreviewProps } from '../utils/avatarPreview';
import { formatRelativeTime } from '../services/postNormalizers';
import { formatCount } from '../utils/followState';
import MediaCarousel from './MediaCarousel';
import MentionText from './MentionText';
import { openProfileById } from '../utils/openProfile';
import { mapsUrl, placeLabel } from '../utils/places';

const CAPTION_PREVIEW = 120;

function ActionIcon({ icon, color = COLORS.textPrimary, label, onPress }) {
  return (
    <Pressable onPress={onPress} hitSlop={s(8)} style={styles.actionIcon} accessibilityRole="button" accessibilityLabel={label}>
      <Ionicons name={icon} size={s(25)} color={color} />
    </Pressable>
  );
}

/**
 * One post like on other platforms: author row, media, actions (like, comment, send), likes,
 * caption with "mehr", comments link and time. Purely presentational; actions come from props.
 */
function PostCard({
  post,
  active = true,
  showCommentsLink = true,
  onLike,
  onDoubleTapLike,
  onComments,
  onLikers,
  onShare,
  onAuthor,
  onMore,
}) {
  const [expanded, setExpanded] = useState(false);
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
