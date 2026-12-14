import { useEffect, useState } from 'react';
import {
  Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { IMAGE_CAPTION_MAX_LENGTH, MAX_ALBUM_PHOTOS, assetKey } from '../utils/chatImages';

/**
 * B4: chosen photos before sending (like WhatsApp): big preview, thumbnails to switch or
 * remove, "+" for more (up to 10), one caption for the album and the send button.
 */
export default function ImageSendPreview({ assets, recipient = null, onChange, onAddMore, onSend, onClose }) {
  const insets = useSafeAreaInsets();
  const [selected, setSelected] = useState(0);
  const [caption, setCaption] = useState('');
  const visible = Array.isArray(assets) && assets.length > 0;

  useEffect(() => {
    if (!visible) {
      setCaption('');
      setSelected(0);
    } else if (selected >= assets.length) {
      setSelected(assets.length - 1);
    }
  }, [assets, selected, visible]);

  if (!visible) return null;
  const current = assets[Math.min(selected, assets.length - 1)];
  const removeAt = (index) => onChange(assets.filter((_, position) => position !== index));
  const send = () => onSend(assets, caption.trim());

  return (
    <Modal visible animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[styles.header, { paddingTop: insets.top + sv(8) }]}>
          <Pressable onPress={onClose} hitSlop={s(10)} style={styles.headerButton} accessibilityRole="button" accessibilityLabel="Abbrechen">
            <Ionicons name="close" size={s(26)} color={COLORS.white} />
          </Pressable>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {assets.length === 1 ? '1 Foto' : `${assets.length} Fotos`}
          </Text>
          <Pressable
            onPress={() => removeAt(selected)}
            hitSlop={s(10)}
            style={styles.headerButton}
            accessibilityRole="button"
            accessibilityLabel="Dieses Foto entfernen"
          >
            <Ionicons name="trash-outline" size={s(22)} color={COLORS.white} />
          </Pressable>
        </View>

        <View style={styles.stage}>
          <Image source={{ uri: current.uri }} style={styles.preview} resizeMode="contain" accessibilityLabel="Ausgewähltes Foto" />
        </View>

        <View style={[styles.bottom, { paddingBottom: insets.bottom + sv(10) }]}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip} keyboardShouldPersistTaps="handled">
            {assets.map((asset, index) => (
              <Pressable
                key={assetKey(asset) ?? index}
                onPress={() => setSelected(index)}
                style={[styles.thumb, index === selected && styles.thumbSelected]}
                accessibilityRole="button"
                accessibilityLabel={`Foto ${index + 1} anzeigen`}
              >
                <Image source={{ uri: asset.uri }} style={styles.thumbImage} resizeMode="cover" />
              </Pressable>
            ))}
            {assets.length < MAX_ALBUM_PHOTOS && onAddMore ? (
              <Pressable
                onPress={onAddMore}
                style={[styles.thumb, styles.addThumb]}
                accessibilityRole="button"
                accessibilityLabel="Weitere Fotos hinzufügen"
              >
                <Ionicons name="add" size={s(26)} color={COLORS.gold} />
              </Pressable>
            ) : null}
          </ScrollView>

          <View style={styles.composer}>
            <View style={styles.inputWrap}>
              <TextInput
                value={caption}
                onChangeText={setCaption}
                placeholder="Bildunterschrift hinzufügen …"
                placeholderTextColor="#9C94A3"
                multiline
                maxLength={IMAGE_CAPTION_MAX_LENGTH}
                style={styles.input}
                accessibilityLabel="Bildunterschrift"
              />
            </View>
            <Pressable
              onPress={send}
              style={({ pressed }) => [styles.send, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={assets.length === 1 ? 'Foto senden' : `${assets.length} Fotos senden`}
            >
              <Ionicons name="arrow-up" size={s(22)} color="#1A1206" />
            </Pressable>
          </View>
          {recipient ? <Text style={styles.recipient} numberOfLines={1}>an {recipient}</Text> : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const THUMB = s(56);

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#07040A' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: s(14),
    paddingBottom: sv(8),
  },
  headerButton: {
    width: s(42),
    height: s(42),
    borderRadius: s(21),
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    color: COLORS.white,
    fontSize: sf(17),
    fontWeight: '700',
  },
  stage: { flex: 1, justifyContent: 'center' },
  preview: { width: '100%', height: '100%' },
  bottom: { paddingTop: sv(10) },
  strip: { paddingHorizontal: s(14), paddingBottom: sv(10) },
  thumb: {
    width: THUMB,
    height: THUMB,
    borderRadius: s(10),
    marginRight: s(8),
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  thumbSelected: { borderColor: COLORS.gold },
  thumbImage: { width: '100%', height: '100%' },
  addThumb: {
    alignItems: 'center',
    justifyContent: 'center',
    borderColor: 'rgba(231,201,138,0.45)',
    borderStyle: 'dashed',
    backgroundColor: 'rgba(231,201,138,0.08)',
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: s(14),
  },
  inputWrap: {
    flex: 1,
    borderRadius: s(26),
    borderWidth: 1,
    borderColor: 'rgba(196,170,214,0.24)',
    backgroundColor: '#1A1220',
    paddingHorizontal: s(18),
    paddingVertical: sv(7),
    minHeight: sv(50),
    justifyContent: 'center',
  },
  input: {
    color: COLORS.white,
    fontSize: sf(16),
    maxHeight: sv(110),
    paddingTop: sv(5),
    paddingBottom: sv(5),
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : null),
  },
  send: {
    width: s(50),
    height: s(50),
    borderRadius: s(25),
    marginLeft: s(10),
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#D9B46C',
    borderWidth: 1,
    borderColor: '#F3D99A',
  },
  recipient: {
    color: '#A39CA8',
    fontSize: sf(13),
    marginTop: sv(8),
    marginLeft: s(22),
  },
  pressed: { opacity: 0.8 },
});
