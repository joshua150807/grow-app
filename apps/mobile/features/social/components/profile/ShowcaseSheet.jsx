import { Alert, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { s, sf, sv } from '../../../../constants/layout';
import { RECOMMENDATION_TYPES } from '../../services/profileExtrasApi';
import { linkHost } from '../../utils/profileDisplay';
import { PROFILE_THEME } from './profileTheme';

const TYPE_BY_KEY = new Map(RECOMMENDATION_TYPES.map((type) => [type.key, type]));

/** Links leave the app only after a question that names the target site. */
export function openExternalLink(link) {
  if (typeof link !== 'string' || !link.startsWith('https://')) return;
  const host = linkHost(link);
  Alert.alert('Externen Link öffnen?', host ? `Du verlässt Grow und öffnest ${host}.` : 'Du verlässt Grow.', [
    { text: 'Abbrechen', style: 'cancel' },
    { text: 'Öffnen', onPress: () => { Linking.openURL(link).catch(() => {}); } },
  ]);
}

function Entry({ title, comment, icon, label, link, index }) {
  return (
    <View style={styles.entry}>
      <View style={styles.entryHead}>
        {icon ? <Ionicons name={icon} size={s(18)} color={PROFILE_THEME.goldMid} style={styles.entryIcon} /> : null}
        {index !== undefined ? <Text style={styles.index}>{index + 1}.</Text> : null}
        <Text style={styles.entryTitle}>{title}</Text>
      </View>
      {label ? <Text style={styles.entryLabel}>{label}</Text> : null}
      {comment ? <Text style={styles.entryComment}>{comment}</Text> : null}
      {link ? (
        <Pressable
          onPress={() => openExternalLink(link)}
          style={({ pressed }) => [styles.link, pressed && styles.pressed]}
          accessibilityRole="link"
          accessibilityLabel={`Link öffnen: ${linkHost(link)}`}
        >
          <Ionicons name="open-outline" size={s(15)} color={PROFILE_THEME.goldText} />
          <Text style={styles.linkText} numberOfLines={1}>{linkHost(link) || 'Link öffnen'}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const HEADERS = {
  goal: { icon: 'bullseye-arrow', title: 'Mein Ziel' },
  achievements: { icon: 'trophy-outline', title: 'Meine Erfolge' },
  recommendations: { icon: 'book-open-variant', title: 'Meine Top 5' },
};

/** Bottom sheet with the details of one card. `card` is 'goal' | 'achievements' | 'recommendations'. */
export default function ShowcaseSheet({ card, showcase, username, onClose }) {
  const insets = useSafeAreaInsets();
  const header = card ? HEADERS[card] : null;
  const recommendations = showcase?.recommendations ?? [];

  return (
    <Modal visible={Boolean(card)} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityRole="button" accessibilityLabel="Schließen" />
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, sv(16)) + sv(8) }]}>
          <View style={styles.handle} />
          {header ? (
            <View style={styles.header}>
              <MaterialCommunityIcons name={header.icon} size={s(30)} color={PROFILE_THEME.goldMid} />
              <View style={styles.headerText}>
                <Text style={styles.title}>
                  {card === 'recommendations' ? `Meine Top ${recommendations.length}` : header.title}
                </Text>
                {username ? <Text style={styles.subtitle}>@{username}</Text> : null}
              </View>
              <Pressable onPress={onClose} hitSlop={s(10)} accessibilityRole="button" accessibilityLabel="Schließen">
                <Ionicons name="close" size={s(24)} color={PROFILE_THEME.textDim} />
              </Pressable>
            </View>
          ) : null}
          <ScrollView style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
            {card === 'goal' && showcase?.goal ? (
              <Entry title={showcase.goal.title} comment={showcase.goal.comment} />
            ) : null}
            {card === 'achievements' ? (showcase?.achievements ?? []).map((item) => (
              <Entry key={item.id} title={item.title} comment={item.comment} icon="ribbon-outline" />
            )) : null}
            {card === 'recommendations' ? recommendations.map((item, index) => {
              const type = TYPE_BY_KEY.get(item.type) ?? TYPE_BY_KEY.get('other');
              return (
                <Entry
                  key={item.id}
                  index={index}
                  title={item.title}
                  comment={item.comment}
                  label={type.label}
                  link={item.link}
                />
              );
            }) : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.6)' },
  sheet: {
    maxHeight: '78%',
    borderTopLeftRadius: s(26),
    borderTopRightRadius: s(26),
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: 'rgba(231,201,138,0.35)',
    backgroundColor: '#0F0814',
    paddingTop: sv(10),
  },
  handle: { alignSelf: 'center', width: s(44), height: 4, borderRadius: 2, backgroundColor: 'rgba(231,201,138,0.35)' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: s(20), paddingTop: sv(14), paddingBottom: sv(8) },
  headerText: { flex: 1, marginLeft: s(12) },
  title: { color: PROFILE_THEME.name, fontSize: sf(21), fontWeight: '900' },
  subtitle: { color: PROFILE_THEME.textDim, fontSize: sf(13), marginTop: sv(2) },
  scroll: { flexGrow: 0 },
  content: { paddingHorizontal: s(20), paddingBottom: sv(8) },
  entry: {
    paddingVertical: sv(14),
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: PROFILE_THEME.divider,
  },
  entryHead: { flexDirection: 'row', alignItems: 'center' },
  entryIcon: { marginRight: s(8) },
  index: { color: PROFILE_THEME.goldText, fontSize: sf(16), fontWeight: '900', marginRight: s(8) },
  entryTitle: { flex: 1, color: PROFILE_THEME.text, fontSize: sf(17), fontWeight: '800' },
  entryLabel: { color: PROFILE_THEME.goldText, fontSize: sf(12), fontWeight: '700', marginTop: sv(4) },
  entryComment: { color: PROFILE_THEME.textSoft, fontSize: sf(14.5), lineHeight: sf(21), marginTop: sv(6) },
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    marginTop: sv(10),
    paddingHorizontal: s(12),
    paddingVertical: sv(7),
    borderRadius: s(12),
    borderWidth: 1,
    borderColor: 'rgba(231,201,138,0.4)',
    maxWidth: '100%',
  },
  linkText: { color: PROFILE_THEME.goldText, fontSize: sf(13), fontWeight: '700', marginLeft: s(6), flexShrink: 1 },
  pressed: { opacity: 0.7 },
});
