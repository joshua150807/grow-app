import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Stack, router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import { logoutCurrentUser } from '../../../services/authSession';
import { isAccountDeletionEnabled } from '../../account/services/accountDeletion';
import {
  MINIMUM_USER_AGE,
  ageErrorMessage,
  ageFromBirthDate,
  declareBirthDate,
  formatBirthDateInput,
  parseBirthDateInput,
  validateBirthDateInput,
} from '../services/ageApi';

export default function AgeCheckScreen() {
  const insets = useSafeAreaInsets();
  const [birthDate, setBirthDate] = useState('');
  const [errorText, setErrorText] = useState('');
  const [saving, setSaving] = useState(false);
  const [tooYoung, setTooYoung] = useState(false);
  const flightRef = useRef(false);

  function leave() {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)');
  }

  async function submit() {
    if (flightRef.current) return;
    const iso = parseBirthDateInput(birthDate);
    const age = iso ? ageFromBirthDate(iso) : null;
    if (age !== null && age >= 0 && age < MINIMUM_USER_AGE) {
      setTooYoung(true);
      return;
    }
    const localError = validateBirthDateInput(birthDate);
    if (localError) {
      setErrorText(localError);
      return;
    }
    flightRef.current = true;
    setSaving(true);
    setErrorText('');
    try {
      await declareBirthDate(iso, { source: 'prompt' });
      leave();
    } catch (error) {
      if (error?.code === 'AGE_ALREADY_DECLARED') leave();
      else if (error?.code === 'AGE_BELOW_MINIMUM') setTooYoung(true);
      else setErrorText(ageErrorMessage(error));
    } finally {
      flightRef.current = false;
      setSaving(false);
    }
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <Stack.Screen options={{ gestureEnabled: false, headerShown: false }} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, { paddingTop: Math.max(insets.top, sv(20)) + sv(24) }]}
      >
        <View style={styles.iconWrap}>
          <Ionicons name={tooYoung ? 'hand-left-outline' : 'calendar-outline'} size={s(30)} color={COLORS.softGold} />
        </View>

        {tooYoung ? (
          <>
            <Text style={styles.title}>Grow ist ab {MINIMUM_USER_AGE} Jahren</Text>
            <Text style={styles.text}>
              Laut deinem Geburtsdatum bist du noch keine {MINIMUM_USER_AGE}. Deshalb kannst du Grow leider noch
              nicht nutzen. Wir haben dein Geburtsdatum nicht gespeichert.
            </Text>
            {isAccountDeletionEnabled() ? (
              <Pressable accessibilityRole="button" onPress={() => router.replace('/delete-account')} style={styles.primaryButton}>
                <Text style={styles.primaryButtonText}>Konto löschen</Text>
              </Pressable>
            ) : null}
            <Pressable accessibilityRole="button" onPress={() => logoutCurrentUser().catch(() => undefined)} style={styles.secondaryButton}>
              <Text style={styles.secondaryButtonText}>Abmelden</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => setTooYoung(false)} style={styles.linkButton}>
              <Text style={styles.linkText}>Datum falsch eingegeben?</Text>
            </Pressable>
          </>
        ) : (
          <>
            <Text style={styles.title}>Wann hast du Geburtstag?</Text>
            <Text style={styles.text}>
              Grow ist ab {MINIMUM_USER_AGE} Jahren. Wir fragen einmalig nach deinem Geburtsdatum. Es ist für andere
              nicht sichtbar und lässt sich danach nur über den Support ändern. Unter 18 gelten automatisch
              Schutzeinstellungen: privates Profil und Nachrichten nur von Leuten, denen du folgst.
            </Text>
            <TextInput
              value={birthDate}
              onChangeText={(text) => setBirthDate(formatBirthDateInput(text))}
              placeholder="TT.MM.JJJJ"
              placeholderTextColor={COLORS.textFaint}
              keyboardType="number-pad"
              maxLength={10}
              editable={!saving}
              accessibilityLabel="Geburtsdatum"
              style={styles.input}
              onSubmitEditing={submit}
            />
            {errorText ? <Text style={styles.errorText}>{errorText}</Text> : null}
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: saving, busy: saving }}
              disabled={saving}
              onPress={submit}
              style={({ pressed }) => [styles.primaryButton, (pressed || saving) && styles.pressed]}
            >
              {saving ? <ActivityIndicator color={COLORS.black} /> : <Text style={styles.primaryButtonText}>Weiter</Text>}
            </Pressable>
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  content: { flexGrow: 1, paddingHorizontal: s(24), paddingBottom: sv(32) },
  iconWrap: { width: s(64), height: s(64), alignSelf: 'center', alignItems: 'center', justifyContent: 'center', marginBottom: sv(18), borderRadius: s(32), borderWidth: 1, borderColor: COLORS.goldBorder, backgroundColor: COLORS.darkCard },
  title: { color: COLORS.paleGold, fontSize: sf(24), fontWeight: '900', textAlign: 'center' },
  text: { marginTop: sv(12), color: COLORS.textSecondary, fontSize: sf(14), lineHeight: sf(21), textAlign: 'center' },
  input: { minHeight: sv(54), marginTop: sv(24), paddingHorizontal: s(16), borderRadius: s(16), borderWidth: 1, borderColor: COLORS.borderMid, backgroundColor: COLORS.backgroundDeep, color: COLORS.textPrimary, fontSize: sf(18), fontWeight: '800', letterSpacing: 1.5, textAlign: 'center' },
  errorText: { marginTop: sv(10), color: COLORS.errorLight, fontSize: sf(12.5), textAlign: 'center' },
  primaryButton: { minHeight: sv(52), marginTop: sv(20), alignItems: 'center', justifyContent: 'center', borderRadius: s(16), backgroundColor: COLORS.warmGold },
  primaryButtonText: { color: COLORS.black, fontSize: sf(14), fontWeight: '900' },
  secondaryButton: { minHeight: sv(48), marginTop: sv(12), alignItems: 'center', justifyContent: 'center', borderRadius: s(16), borderWidth: 1, borderColor: COLORS.goldBorder },
  secondaryButtonText: { color: COLORS.softGold, fontSize: sf(14), fontWeight: '800' },
  linkButton: { marginTop: sv(16), alignItems: 'center', paddingVertical: sv(8) },
  linkText: { color: COLORS.textDim, fontSize: sf(12.5), textDecorationLine: 'underline' },
  pressed: { opacity: 0.7 },
});
