import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import { setAudioModeAsync } from 'expo-audio';

// Vorlesen auf Deutsch. expo-speech gibt es erst ab dem Build, der das Paket enthält.
// Ältere Builds bekommen den JS-Code per EAS Update: dann wird der Knopf ausgeblendet.
const hasNativeModule = Platform.OS !== 'web' && Boolean(requireOptionalNativeModule('ExpoSpeech'));
const Speech = hasNativeModule ? require('expo-speech') : null;

const LANGUAGE = 'de-DE';

let cachedVoicePromise = null;

// Beste verfügbare deutsche Stimme (Premium/Enhanced, wenn auf dem Gerät geladen).
function getGermanVoice() {
  if (!cachedVoicePromise) {
    cachedVoicePromise = Speech.getAvailableVoicesAsync()
      .then((voices) => {
        const german = voices.filter(voice => voice.language?.toLowerCase().startsWith('de'));
        const enhanced = german.find(voice => voice.quality === Speech.VoiceQuality.Enhanced);
        return (enhanced ?? german[0])?.identifier ?? null;
      })
      .catch(() => null);
  }
  return cachedVoicePromise;
}

export function useReadAloud() {
  const [speaking, setSpeaking] = useState(false);
  const sessionRef = useRef(0);

  const stop = useCallback(() => {
    if (!Speech) return;
    sessionRef.current += 1;
    setSpeaking(false);
    void Speech.stop();
  }, []);

  // Liest die Abschnitte nacheinander. Einzelne Abschnitte halten die Länge
  // unter dem Android-Limit pro Aufruf.
  const speak = useCallback(async (parts) => {
    if (!Speech) return;

    const texts = parts.map(part => (part ?? '').trim()).filter(Boolean);
    if (texts.length === 0) return;

    await Speech.stop();
    sessionRef.current += 1;
    const session = sessionRef.current;
    setSpeaking(true);

    try {
      // Auch bei aktivem Stumm-Schalter hörbar, wie die Videos.
      await setAudioModeAsync({ playsInSilentMode: true });
    } catch {
      // Ohne Audio-Modus wird trotzdem vorgelesen.
    }

    const voice = await getGermanVoice();
    if (session !== sessionRef.current) return;

    const finish = () => {
      if (session === sessionRef.current) setSpeaking(false);
    };

    texts.forEach((text, index) => {
      const isLast = index === texts.length - 1;
      Speech.speak(text, {
        language: LANGUAGE,
        ...(voice ? { voice } : {}),
        rate: 0.95,
        onDone: isLast ? finish : undefined,
        onStopped: isLast ? finish : undefined,
        onError: finish,
      });
    });
  }, []);

  // Beim Verlassen des Szenarios nicht weiterreden.
  useEffect(() => () => {
    if (Speech) void Speech.stop();
  }, []);

  return {
    available: Boolean(Speech),
    speaking,
    speak,
    stop,
  };
}
