import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, View, Text, ActivityIndicator } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../../constants/colors';
import { s } from '../../../../constants/layout';
import {
  isLeitfragenUnlocked,
  subscribeLeitfragenLock,
  unlockLeitfragen,
} from '../lock/leitfragenLock';
import { styles } from '../styles/leitfragenStyles';
import GoldButton from './GoldButton';
import LeitfragenScreenFrame from './LeitfragenScreenFrame';

function leave() {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace('/tools');
  }
}

// Schützt alle Leitfragen-Screens mit Face ID / Touch ID / Gerätecode.
// Der Inhalt wird erst nach dem ersten Entsperren geladen. Sperrt die App später wieder
// (länger im Hintergrund), legt sich die Sperre darüber, damit Entwürfe erhalten bleiben.
export default function LeitfragenLockGate({ children }) {
  const [unlocked, setUnlocked] = useState(isLeitfragenUnlocked);
  const [hasUnlockedOnce, setHasUnlockedOnce] = useState(isLeitfragenUnlocked);
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);

  // Pro Sperre nur einmal automatisch fragen: nach „Abbrechen“ nicht in einer Schleife neu öffnen.
  const autoPromptedRef = useRef(false);

  useEffect(() => subscribeLeitfragenLock((value) => {
    setUnlocked(value);
    if (value) {
      setHasUnlockedOnce(true);
      setMessage(null);
    } else {
      autoPromptedRef.current = false;
    }
  }), []);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      setAppActive(state === 'active');
    });
    return () => subscription.remove();
  }, []);

  const unlock = useCallback(async () => {
    setBusy(true);
    setMessage(null);
    const result = await unlockLeitfragen();
    setBusy(false);
    if (result === 'failed') {
      setMessage('Entsperren hat nicht geklappt. Bitte versuche es erneut.');
    }
  }, []);

  useEffect(() => {
    if (unlocked || !appActive || autoPromptedRef.current) return;
    autoPromptedRef.current = true;
    void unlock();
  }, [appActive, unlock, unlocked]);

  const locked = !unlocked;
  // Im App-Umschalter keine Antworten zeigen.
  const covered = unlocked && !appActive;

  return (
    <View style={styles.flex}>
      {hasUnlockedOnce ? children : null}

      {locked ? (
        <View style={styles.lockLayer}>
          <LeitfragenScreenFrame title="Leitfragen" subtitle="Reise durch dein Traumleben" onBack={leave}>
            <View style={styles.lockContent}>
              <View style={styles.lockIconCircle}>
                <Ionicons name="lock-closed" size={s(40)} color={COLORS.warmGold} />
              </View>
              <Text style={styles.lockTitle}>Deine Antworten sind geschützt</Text>
              <Text style={styles.lockText}>
                Hier stehen deine Ziele, Träume und Schwächen. Entsperre mit Face ID oder deinem Gerätecode.
              </Text>
              {message ? <Text style={styles.lockError}>{message}</Text> : null}
            </View>
            <View style={styles.footer}>
              {busy ? (
                <ActivityIndicator color={COLORS.warmGold} />
              ) : (
                <GoldButton label="Entsperren" onPress={unlock} showChevron={false} />
              )}
            </View>
          </LeitfragenScreenFrame>
        </View>
      ) : null}

      {covered ? (
        <View style={styles.lockLayer}>
          <LeitfragenScreenFrame title="Leitfragen">
            <View style={styles.lockContent}>
              <View style={styles.lockIconCircle}>
                <Ionicons name="lock-closed" size={s(40)} color={COLORS.warmGold} />
              </View>
            </View>
          </LeitfragenScreenFrame>
        </View>
      ) : null}
    </View>
  );
}
