import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { archiveRowSubtitle } from '../utils/chatListState';
import GlowCard from './ui/GlowCard';

/** B3: "Archivierte Chats" above the chat list, with a gold dot while something is unread. */
export default function ArchivedChatsRow({ archive, onPress }) {
  const unread = archive.unreadChats > 0;
  return (
    <GlowCard
      onPress={onPress}
      seed="archived-chats"
      variant="plain"
      glow={false}
      style={styles.card}
      contentStyle={styles.content}
      accessibilityLabel={`Archivierte Chats, ${archiveRowSubtitle(archive)}`}
    >
      <View style={styles.icon}>
        <Ionicons name="archive-outline" size={s(22)} color={COLORS.gold} />
      </View>
      <View style={styles.text}>
        <Text style={styles.title}>Archivierte Chats</Text>
        <Text style={[styles.subtitle, unread && styles.subtitleUnread]} numberOfLines={1}>{archiveRowSubtitle(archive)}</Text>
      </View>
      {unread ? <View style={styles.dot} /> : null}
      <Ionicons name="chevron-forward" size={s(20)} color="#A39CA8" />
    </GlowCard>
  );
}

const styles = StyleSheet.create({
  card: { marginBottom: sv(12) },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: s(14),
    paddingVertical: sv(12),
  },
  icon: {
    width: s(44),
    height: s(44),
    borderRadius: s(22),
    borderWidth: 1.2,
    borderColor: 'rgba(231,201,138,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1, marginLeft: s(14) },
  title: { color: COLORS.white, fontSize: sf(17), fontWeight: '700' },
  subtitle: { color: '#BDB6C2', fontSize: sf(14), marginTop: sv(3) },
  subtitleUnread: { color: COLORS.softGold },
  dot: {
    width: s(10),
    height: s(10),
    borderRadius: s(5),
    backgroundColor: COLORS.gold,
    marginRight: s(10),
  },
});
