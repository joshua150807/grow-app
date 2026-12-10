import { Alert } from 'react-native';
import * as ImagePicker from 'expo-image-picker';

import { pickerNeedsBase64 } from '../../social/services/mediaUpload';
import { MAX_ALBUM_PHOTOS } from '../utils/chatImages';

/**
 * B4: photos for a chat message. 'camera' takes one photo, 'library' up to `remaining` at once
 * (in the order they were tapped). Resolves with picker assets, or [] when cancelled or denied.
 * Only photos: videos and files are not sent in chats.
 */
export async function pickChatImages(source, { remaining = MAX_ALBUM_PHOTOS } = {}) {
  const camera = source === 'camera';
  const permission = camera
    ? await ImagePicker.requestCameraPermissionsAsync()
    : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    Alert.alert('Berechtigung nötig', camera
      ? 'Bitte erlaube Grow den Zugriff auf deine Kamera, um ein Foto zu senden. Das geht in den Einstellungen deines Geräts.'
      : 'Bitte erlaube Grow den Zugriff auf deine Fotos, um sie zu senden. Das geht in den Einstellungen deines Geräts.');
    return [];
  }
  const options = {
    mediaTypes: ['images'],
    quality: 1,
    base64: pickerNeedsBase64(),
    exif: false,
  };
  const result = camera
    ? await ImagePicker.launchCameraAsync(options)
    : await ImagePicker.launchImageLibraryAsync({
      ...options,
      allowsMultipleSelection: remaining > 1,
      selectionLimit: Math.max(1, Math.min(remaining, MAX_ALBUM_PHOTOS)),
      orderedSelection: true,
    });
  if (result.canceled || !Array.isArray(result.assets)) return [];
  return result.assets.filter((asset) => asset?.uri && (!asset.type || asset.type === 'image'));
}
