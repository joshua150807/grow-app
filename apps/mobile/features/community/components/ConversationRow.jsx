import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { communityStyles } from '../styles/communityStyles';
import {
  formatConversationTime,
  getConversationTitle,
  getLastMessagePreview,
} from '../utils/chatFormat';
import GroupAvatar from './GroupAvatar';
import UserAvatar from './UserAvatar';

export default function ConversationRow({ conversation, currentUserId, onPress }) {
  const unread = conversation.unreadCount > 0;
  const isGroup = conversation.type === 'group';
  const title = getConversationTitle(conversation);

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [communityStyles.card, pressed && communityStyles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`Chat mit ${title}${unread ? `, ${conversation.unreadCount} ungelesen` : ''}`}
    >
      <View style={communityStyles.row}>
        {isGroup ? (
          <GroupAvatar uri={conversation.groupAvatarUrl} title={title} preview onPress={onPress} />
        ) : (
          <UserAvatar uri={conversation.peer?.avatarUrl} username={conversation.peer?.username} />
        )}
        <View style={communityStyles.rowText}>
          <View style={styles.titleRow}>
            <Text style={[communityStyles.rowTitle, styles.title]} numberOfLines={1}>{title}</Text>
            <Text style={[styles.time, unread && styles.timeUnread]}>
              {formatConversationTime(conversation.lastMessage?.createdAt ?? conversation.createdAt)}
            </Text>
          </View>
          <View style={styles.titleRow}>
            <Text style={[communityStyles.rowSubtitle, styles.preview, unread && styles.previewUnread]} numberOfLines={1}>
              {getLastMessagePreview(conversation, currentUserId)}
            </Text>
            {conversation.muted ? (
              <Ionicons name="notifications-off-outline" size={s(14)} color={COLORS.textFaint} />
            ) : null}
            {unread ? (
              <View style={[communityStyles.badge, styles.badge]}>
                <Text style={communityStyles.badgeText}>
                  {conversation.unreadCount > 99 ? '99+' : conversation.unreadCount}
                </Text>
              </View>
            ) : null}
          </View>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  groupAvatar: {
    width: s(44),
    height: s(44),
    borderRadius: s(22),
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(231,201,138,0.10)',
    borderWidth: 1,
    borderColor: COLORS.goldBorder,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  title: {
    flex: 1,
  },
  time: {
    color: COLORS.textFaint,
    fontSize: sf(11),
    marginLeft: s(8),
  },
  timeUnread: {
    color: COLORS.gold,
  },
  preview: {
    flex: 1,
    marginTop: sv(3),
  },
  previewUnread: {
    color: COLORS.textSecondary,
    fontWeight: '600',
  },
  badge: {
    marginLeft: s(8),
  },
});
