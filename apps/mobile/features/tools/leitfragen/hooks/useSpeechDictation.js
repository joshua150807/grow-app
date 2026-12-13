import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

// Das native Modul wird bewusst optional geladen: In älteren App-Builds (vor 1.0.9) und
// in Expo Go existiert es nicht. Dann ist `SpeechModule` null und der Button wird ausgeblendet,
// statt dass ein EAS Update die App crasht.
const SpeechModule = Platform.OS === 'web'
  ? null
  : requireOptionalNativeModule('ExpoSpeechRecognition');

function isSpeechAvailable() {
  if (!SpeechModule) return false;

  try {
    return SpeechModule.isRecognitionAvailable?.() ?? true;
  } catch {
    return false;
  }
}

function joinText(base, addition) {
  const cleanAddition = (addition ?? '').trim();
  if (!cleanAddition) return base;
  if (!base || !base.trim()) return cleanAddition;

  const separator = /\s$/.test(base) ? '' : ' ';
  return `${base}${separator}${cleanAddition}`;
}

function getErrorMessage(code) {
  switch (code) {
    case 'not-allowed':
      return 'Bitte erlaube Mikrofon und Spracherkennung in den Einstellungen.';
    case 'language-not-supported':
    case 'service-not-allowed':
      return 'Spracherkennung ist auf diesem Gerät gerade nicht verfügbar.';
    case 'network':
      return 'Spracherkennung braucht gerade eine Internetverbindung.';
    case 'interrupted':
      return 'Das Diktat wurde unterbrochen (z. B. durch einen Anruf). Tippe erneut auf „Einsprechen“.';
    case 'audio-capture':
      return 'Das Mikrofon ist gerade nicht verfügbar. Bitte versuche es erneut.';
    case 'no-speech':
    case 'speech-timeout':
    case 'aborted':
      return null;
    default:
      return 'Spracheingabe hat nicht funktioniert. Bitte versuche es erneut.';
  }
}

// Diktat auf Deutsch: erkannter Text wird an den bestehenden Text angehängt.
export function useSpeechDictation({ onText }) {
  const [available] = useState(isSpeechAvailable);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState(null);

  const onTextRef = useRef(onText);
  const baseTextRef = useRef('');
  const listeningRef = useRef(false);
  // Letztes festgeschriebenes Segment: iOS liefert dasselbe Endergebnis teils doppelt,
  // dann würde der Satz zweimal im Text landen.
  const lastFinalRef = useRef({ text: '', interimSince: true });

  useEffect(() => {
    onTextRef.current = onText;
  }, [onText]);

  useEffect(() => {
    if (!SpeechModule) return undefined;

    const subscriptions = [
      SpeechModule.addListener('result', (event) => {
        if (!listeningRef.current) return;

        const transcript = (event?.results?.[0]?.transcript ?? '').trim();

        if (event?.isFinal) {
          const lastFinal = lastFinalRef.current;
          if (transcript && transcript === lastFinal.text && !lastFinal.interimSince) return;
          lastFinalRef.current = { text: transcript, interimSince: false };
        } else if (transcript) {
          lastFinalRef.current.interimSince = true;
        }

        const combined = joinText(baseTextRef.current, transcript);
        onTextRef.current?.(combined);

        // Finale Segmente festschreiben, damit folgende Segmente angehängt werden.
        if (event?.isFinal) {
          baseTextRef.current = combined;
        }
      }),
      SpeechModule.addListener('error', (event) => {
        const message = getErrorMessage(event?.error);
        if (message) setError(message);
      }),
      SpeechModule.addListener('end', () => {
        listeningRef.current = false;
        setListening(false);
      }),
    ];

    return () => {
      subscriptions.forEach(subscription => subscription?.remove?.());

      if (listeningRef.current) {
        listeningRef.current = false;
        try {
          SpeechModule.abort();
        } catch {
          // Modul bereits gestoppt.
        }
      }
    };
  }, []);

  // stop(): beendet die Aufnahme, das letzte (finale) Ergebnis wird noch übernommen.
  const stop = useCallback(() => {
    if (!SpeechModule || !listeningRef.current) return;

    setListening(false);

    try {
      SpeechModule.stop();
    } catch {
      listeningRef.current = false;
    }
  }, []);

  // cancel(): sofort abbrechen, späte Ergebnisse werden verworfen (z. B. beim Fragenwechsel).
  const cancel = useCallback(() => {
    if (!SpeechModule || !listeningRef.current) return;

    listeningRef.current = false;
    setListening(false);

    try {
      SpeechModule.abort();
    } catch {
      // Ignorieren: Erkennung lief bereits nicht mehr.
    }
  }, []);

  const start = useCallback(async (currentText) => {
    if (!SpeechModule || listeningRef.current) return;

    setError(null);

    try {
      const permission = await SpeechModule.requestPermissionsAsync();
      if (!permission?.granted) {
        setError(getErrorMessage('not-allowed'));
        return;
      }

      baseTextRef.current = currentText ?? '';
      lastFinalRef.current = { text: '', interimSince: true };
      listeningRef.current = true;
      setListening(true);

      SpeechModule.start({
        lang: 'de-DE',
        interimResults: true,
        continuous: true,
        addsPunctuation: true,
        // Längeres freies Sprechen statt kurzer Befehle: bessere Erkennung ganzer Sätze.
        iosTaskHint: 'dictation',
      });
    } catch {
      listeningRef.current = false;
      setListening(false);
      setError(getErrorMessage());
    }
  }, []);

  const toggle = useCallback((currentText) => {
    if (listening) {
      stop();
    } else {
      void start(currentText);
    }
  }, [listening, start, stop]);

  return {
    available,
    listening,
    error,
    start,
    stop,
    cancel,
    toggle,
    clearError: () => setError(null),
  };
}
