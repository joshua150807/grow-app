import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import UserAvatar from '../../community/components/UserAvatar';

/** "Share" sheet of the story editor (arrow button): pick the audience, then share. */
export default function StoryShareSheet({ avatarUrl, username, video, onClose, onShare, onEditList }) {
  const insets = useSafeAreaInsets();
  const [audience, setAudience] = useState('everyone');
  const options = [
    {
      key: 'everyone',
      title: 'Deine Story',
      hint: 'Alle, die deine Storys sehen dürfen',
      icon: <UserAvatar uri={avatarUrl} username={username} size={s(40)} />,
    },
    {
      key: 'close_friends',
      title: 'Enge Freunde',
      hint: 'Nur Personen auf deiner Liste',
      icon: <View style={styles.star}><Ionicons name="star" size={s(18)} color={COLORS.white} /></View>,
    },
  ];

  return (
    <View style={styles.backdrop}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Schließen" />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + sv(12) }]}>
        <View style={styles.handle} />
        <Text style={styles.title}>Teilen</Text>
        {options.map((option) => {
          const selected = audience === option.key;
          return (
            <Pressable
              key={option.key}
              onPress={() => setAudience(option.key)}
              style={({ pressed }) => [styles.option, pressed && styles.pressed]}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
            >
              {option.icon}
              <View style={styles.optionText}>
                <Text style={styles.optionTitle}>{option.title}</Text>
                <Text style={styles.optionHint}>{option.hint}</Text>
              </View>
              {option.key === 'close_friends' ? (
                <Pressable onPress={onEditList} hitSlop={s(8)} accessibilityRole="button" style={styles.listLinkWrap}>
                  <Text style={styles.listLink}>Liste</Text>
                </Pressable>
              ) : null}
              <View style={[styles.radio, selected && styles.radioOn]}>
                {selected ? <Ionicons name="checkmark" size={s(15)} color={COLORS.background} /> : null}
              </View>
            </Pressable>
          );
        })}
        <Text style={styles.notice}>
          {video ? 'Videos prüft unser Team, bevor andere sie sehen.' : 'Bild, Texte und Sticker werden automatisch geprüft.'}
          {' '}Deine Story ist 24 Stunden sichtbar.
        </Text>
        <Pressable
          onPress={() => onShare(audience)}
          style={({ pressed }) => [styles.shareButton, audience === 'close_friends' && styles.shareButtonFriends, pressed && styles.pressed]}
          accessibilityRole="button"
        >
          <Text style={styles.shareText}>Teilen</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: COLORS.darkCard2, borderTopLeftRadius: s(22), borderTopRightRadius: s(22), paddingHorizontal: s(18) },
  handle: { alignSelf: 'center', width: s(40), height: s(5), borderRadius: s(3), backgroundColor: 'rgba(255,255,255,0.3)', marginVertical: sv(10) },
  title: { color: COLORS.white, fontSize: sf(17), fontWeight: '900', textAlign: 'center', marginBottom: sv(10) },
  option: { flexDirection: 'row', alignItems: 'center', gap: s(12), paddingVertical: sv(10) },
  optionText: { flex: 1 },
  optionTitle: { color: COLORS.white, fontSize: sf(15), fontWeight: '800' },
  optionHint: { color: COLORS.textDim, fontSize: sf(12), marginTop: sv(2) },
  star: { width: s(40), height: s(40), borderRadius: s(20), backgroundColor: COLORS.closeFriends, alignItems: 'center', justifyContent: 'center' },
  listLinkWrap: { paddingHorizontal: s(4) },
  listLink: { color: COLORS.closeFriends, fontSize: sf(13), fontWeight: '800' },
  radio: { width: s(24), height: s(24), borderRadius: s(12), borderWidth: 2, borderColor: 'rgba(255,255,255,0.45)', alignItems: 'center', justifyContent: 'center' },
  radioOn: { backgroundColor: COLORS.gold, borderColor: COLORS.gold },
  notice: { color: COLORS.textDim, fontSize: sf(12), lineHeight: sf(17), marginTop: sv(8), marginBottom: sv(14) },
  shareButton: { height: s(48), borderRadius: s(14), backgroundColor: COLORS.gold, alignItems: 'center', justifyContent: 'center' },
  shareButtonFriends: { backgroundColor: COLORS.closeFriends },
  shareText: { color: COLORS.background, fontSize: sf(16), fontWeight: '900' },
  pressed: { opacity: 0.7 },
});
