import { Alert } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { decode } from 'base64-arraybuffer';

import { supabase } from '../../../services/supabaseClient';
import { confirmGroupAvatar, createGroupAvatarUpload } from './conversationApi';

// Same bucket and limits as profile pictures; the backend signs the upload into the group's
// own folder and only the group admin may confirm it.
const BUCKET = 'profile-avatars';
const MAX_BYTES = 5_242_880;
const ALLOWED = new Set(['image/jpeg', 'image/png', 'image/webp']);

export function inferGroupImageMimeType(asset) {
  if (ALLOWED.has(asset?.mimeType)) return asset.mimeType;
  const candidate = `${asset?.fileName ?? ''} ${asset?.uri ?? ''}`.toLowerCase();
  if (/\.jpe?g(?:$|[?#\s])/.test(candidate)) return 'image/jpeg';
  if (/\.png(?:$|[?#\s])/.test(candidate)) return 'image/png';
  if (/\.webp(?:$|[?#\s])/.test(candidate)) return 'image/webp';
  return null;
}

/** Opens the photo library with a square crop. Resolves null when cancelled or unusable. */
export async function pickGroupImage() {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    Alert.alert('Berechtigung nötig', 'Bitte erlaube Grow den Zugriff auf deine Fotos.');
    return null;
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.8,
    base64: true,
  });
  if (result.canceled) return null;
  const asset = result.assets?.[0];
  const mimeType = inferGroupImageMimeType(asset);
  if (!asset?.uri || !asset?.base64) {
    Alert.alert('Fehler', 'Das Bild konnte nicht für den Upload vorbereitet werden.');
    return null;
  }
  if (!mimeType) {
    Alert.alert('Dateityp nicht unterstützt', 'Bitte verwende ein JPG-, PNG- oder WebP-Bild.');
    return null;
  }
  if (typeof asset.fileSize === 'number' && asset.fileSize > MAX_BYTES) {
    Alert.alert('Bild zu groß', 'Bitte wähle ein Bild bis maximal 5 MB aus.');
    return null;
  }
  return { uri: asset.uri, base64: asset.base64, mimeType };
}

/** Uploads a picked image as the group picture and resolves the updated conversation. */
export async function uploadGroupAvatar(conversationId, image) {
  const upload = await createGroupAvatarUpload(conversationId, image.mimeType);
  const { error } = await supabase.storage
    .from(BUCKET)
    .uploadToSignedUrl(upload.path, upload.token, decode(image.base64), { contentType: image.mimeType });
  if (error) throw error;
  return confirmGroupAvatar(conversationId, upload.path);
}
