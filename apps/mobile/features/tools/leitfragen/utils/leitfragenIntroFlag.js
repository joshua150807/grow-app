import AsyncStorage from '@react-native-async-storage/async-storage';

const INTRO_SEEN_KEY = '@grow/leitfragen_intro_seen:v1';

export async function hasSeenLeitfragenIntro() {
  try {
    return (await AsyncStorage.getItem(INTRO_SEEN_KEY)) === 'true';
  } catch {
    return false;
  }
}

export async function markLeitfragenIntroSeen() {
  try {
    await AsyncStorage.setItem(INTRO_SEEN_KEY, 'true');
  } catch {
    // Kein Blocker: Intro wird dann beim nächsten Mal erneut gezeigt.
  }
}
