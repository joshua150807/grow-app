import AsyncStorage from '@react-native-async-storage/async-storage';

import { pushRecentEmoji } from '../utils/messageActions';

// Only on the device: which emojis this person picked lately (picker tab "Zuletzt").
const STORAGE_KEY = 'grow.community.recentEmojis.v1';

export async function loadRecentEmojis() {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === 'string' && item.length <= 32) : [];
  } catch {
    return [];
  }
}

export async function rememberEmoji(emoji) {
  const next = pushRecentEmoji(await loadRecentEmojis(), emoji);
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {});
  return next;
}
