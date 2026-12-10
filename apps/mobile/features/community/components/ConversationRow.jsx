import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import {
  formatConversationTime,
  getConversationTitle,
  getLastMessagePreview,
} from '../utils/chatFormat';
import { isActiveNow } from '../utils/chatStatus';
import { isMutedNow } from '../utils/chatListState';
import GroupAvatar from './GroupAvatar';
import GlowCard from './ui/GlowCard';
import UserAvatar from './UserAvatar';

const AVATAR = s(54);

export function RingedAvatar({ uri, username, size = AVATAR, group = false, groupTitle, onPress, online = false }) {
  const outer = size + s(6);
  const dot = Math.max(s(12), Math.round(size * 0.26));
  return (
    <View style={[styles.ring, { width: outer, height: outer, borderRadius: outer / 2 }]}>
      {group ? (
        <GroupAvatar uri={uri} title={groupTitle} size={size} preview onPress={onPress} />
      ) : (
        <UserAvatar uri={uri} username={username} size={size} />
      )}
      {/* B1: green dot while the person is active (never in groups). */}
      {online && !group ? (
        <View
          style={[styles.onlineDot, { width: dot, height: dot, borderRadius: dot / 2 }]}
          accessible
          accessibilityLabel="Gerade aktiv"
        />
      ) : null}
    </View>
  );
}

export default function ConversationRow({ conversation, currentUserId, onPress, onLongPress }) {
  const unread = conversation.unreadCount > 0;
  // B3: muted chats keep a grey count; pinned ones show a pin.
  const muted = isMutedNow(conversation);
  const isGroup = conversation.type === 'group';
  const title = getConversationTitle(conversation);
  // The redesign shows names without the @ in the list; the chat header keeps it.
  const displayTitle = isGroup ? title : title.replace(/^@/, '');

  return (
    <GlowCard
      onPress={onPress}
      onLongPress={onLongPress}
      seed={conversation.id}
      variant="plain"
      style={styles.card}
      contentStyle={styles.content}
      accessibilityLabel={`Chat mit ${title}${conversation.pinned ? ', angepinnt' : ''}${muted ? ', stumm' : ''}${unread ? `, ${conversation.unreadCount} ungelesen` : ''}`}
      accessibilityHint={onLongPress ? 'Gedrückt halten für Anpinnen, Stummschalten und Archivieren' : undefined}
    >
      <RingedAvatar
        uri={isGroup ? conversation.groupAvatarUrl : conversation.peer?.avatarUrl}
        username={conversation.peer?.username}
        group={isGroup}
        groupTitle={title}
        onPress={onPress}
        online={!isGroup && isActiveNow(conversation.peerActiveAt)}
      />
      <View style={styles.text}>
        <View style={styles.line}>
          <Text style={styles.title} numberOfLines={1}>{displayTitle}</Text>
          {conversation.pinned ? (
            <Ionicons name="pin" size={s(15)} color={COLORS.softGold} style={styles.pinIcon} accessibilityElementsHidden />
          ) : null}
          <Text style={[styles.time, unread && !muted && styles.timeUnread]}>
            {formatConversationTime(conversation.lastMessage?.createdAt ?? conversation.createdAt)}
          </Text>
        </View>
        <View style={[styles.line, styles.secondLine]}>
          <Text style={[styles.preview, unread && styles.previewUnread]} numberOfLines={1}>
            {getLastMessagePreview(conversation, currentUserId)}
          </Text>
          {muted ? (
            <Ionicons name="notifications-off-outline" size={s(18)} color="#C9C2CE" style={styles.statusIcon} />
          ) : null}
          {unread ? (
            <View style={[styles.badge, muted && styles.badgeMuted]}>
              <Text style={styles.badgeText}>
                {conversation.unreadCount > 99 ? '99+' : conversation.unreadCount}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
    </GlowCard>
  );
}

const styles = StyleSheet.create({
  card: {
    marginBottom: sv(12),
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: s(14),
    paddingVertical: sv(14),
  },
  onlineDot: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    backgroundColor: '#3DDC84',
    borderWidth: 2.5,
    borderColor: '#120B1A',
  },
  ring: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: 'rgba(231,201,138,0.7)',
  },
  text: {
    flex: 1,
    marginLeft: s(14),
  },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  secondLine: {
    marginTop: sv(5),
  },
  title: {
    flex: 1,
    color: COLORS.white,
    fontSize: sf(18),
    fontWeight: '700',
  },
  time: {
    color: '#C9C2CE',
    fontSize: sf(14),
    marginLeft: s(8),
  },
  timeUnread: {
    color: COLORS.softGold,
  },
  preview: {
    flex: 1,
    color: '#BDB6C2',
    fontSize: sf(15),
  },
  previewUnread: {
    color: '#EDE7F0',
    fontWeight: '600',
  },
  statusIcon: {
    marginLeft: s(8),
  },
  pinIcon: {
    marginLeft: s(6),
    transform: [{ rotate: '45deg' }],
  },
  badgeMuted: {
    backgroundColor: '#8E8794',
  },
  badge: {
    minWidth: s(26),
    height: s(26),
    borderRadius: s(13),
    paddingHorizontal: s(7),
    marginLeft: s(8),
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.gold,
  },
  badgeText: {
    color: COLORS.background,
    fontSize: sf(14),
    fontWeight: '800',
  },
});
