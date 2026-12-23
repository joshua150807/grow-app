import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import { endSessionAfterAccountDeletion } from '../../../services/authSession';
import { useMonetization, resetMonetizationState } from '../../monetization/monetizationState';
import {
  logOutPurchases,
  openSubscriptionManagement,
  STORE_SUBSCRIPTIONS_URL,
} from '../../premium/services/purchases';
import {
  ACCOUNT_DELETION_CONFIRM_WORD,
  accountDeletionErrorMessage,
  deleteOwnAccount,
  isDeletionConfirmed,
} from '../services/accountDeletion';

const DELETED_ITEMS = [
  'Profil, Benutzername und Profilbild',
  'Trainingspläne, Einheiten, Läufe, Habits, Ziele, Todos, Journal und Notizen',
  'Posts, Stories, Fotos, Videos, Kommentare, Chats und Freundschaften',
  'Grow Points, Grow Coins und Gespräche mit dem KI Mentor',
];

export default function DeleteAccountScreen() {
  const insets = useSafeAreaInsets();
  const monetization = useMonetization({ refresh: false });
  const [confirmText, setConfirmText] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const flightRef = useRef(false);

  const premiumActive = Boolean(monetization.premium.active);
  const confirmed = isDeletionConfirmed(confirmText);

  async function openStoreSubscriptions() {
    const opened = await openSubscriptionManagement();
    if (!opened) await Linking.openURL(STORE_SUBSCRIPTIONS_URL).catch(() => undefined);
  }

  async function performDeletion() {
    if (flightRef.current) return;
    flightRef.current = true;
    setIsDeleting(true);
    setErrorMessage('');
    try {
      await deleteOwnAccount();
    } catch (error) {
      setErrorMessage(accountDeletionErrorMessage(error));
      setIsDeleting(false);
      flightRef.current = false;
      return;
    }
    await logOutPurchases().catch(() => undefined);
    resetMonetizationState();
    Alert.alert('Konto gelöscht', 'Dein Grow-Konto und deine Daten wurden gelöscht.');
    await endSessionAfterAccountDeletion();
  }

  function confirmDeletion() {
    if (!confirmed || isDeleting) return;
    Alert.alert(
      'Konto endgültig löschen?',
      'Das kann nicht rückgängig gemacht werden.',
      [
        { text: 'Abbrechen', style: 'cancel' },
        { text: 'Endgültig löschen', style: 'destructive', onPress: performDeletion },
      ],
    );
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <View style={[styles.header, { paddingTop: Math.max(insets.top, sv(12)) }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Zurück"
          onPress={() => router.back()}
          disabled={isDeleting}
          style={styles.backButton}
        >
          <Ionicons name="chevron-back" size={s(23)} color={COLORS.softGold} />
        </Pressable>
        <Text style={styles.title}>Konto löschen</Text>
      </View>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, sv(20)) + sv(24) }]}
      >
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Das wird endgültig gelöscht</Text>
          {DELETED_ITEMS.map((item) => (
            <View key={item} style={styles.itemRow}>
              <Ionicons name="close-circle-outline" size={s(17)} color={COLORS.errorLight} />
              <Text style={styles.itemText}>{item}</Text>
            </View>
          ))}
          <Text style={styles.hint}>
            Meldungen, die du abgeschickt hast, bleiben ohne deinen Namen zur Moderation erhalten.
          </Text>
        </View>

        <View style={[styles.card, styles.subscriptionCard]}>
          <View style={styles.itemRow}>
            <Ionicons name="card-outline" size={s(18)} color={COLORS.softGold} />
            <Text style={styles.cardTitleInline}>
              {premiumActive ? 'Du hast Grow Premium' : 'Hast du ein Abo?'}
            </Text>
          </View>
          <Text style={styles.text}>
            Das Löschen deines Kontos beendet kein Abo im App Store oder bei Google Play. Kündige es
            bitte vorher, sonst wird es weiter abgerechnet.
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={openStoreSubscriptions}
            style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
          >
            <Text style={styles.secondaryButtonText}>Abo verwalten</Text>
          </Pressable>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Bestätigen</Text>
          <Text style={styles.text}>
            Gib {ACCOUNT_DELETION_CONFIRM_WORD} ein, um dein Konto zu löschen.
          </Text>
          <TextInput
            value={confirmText}
            onChangeText={setConfirmText}
            editable={!isDeleting}
            autoCapitalize="characters"
            autoCorrect={false}
            placeholder={ACCOUNT_DELETION_CONFIRM_WORD}
            placeholderTextColor={COLORS.textFaint}
            accessibilityLabel={`${ACCOUNT_DELETION_CONFIRM_WORD} eingeben`}
            style={styles.input}
          />
          {errorMessage ? <Text style={styles.errorText}>{errorMessage}</Text> : null}
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !confirmed || isDeleting, busy: isDeleting }}
            disabled={!confirmed || isDeleting}
            onPress={confirmDeletion}
            style={({ pressed }) => [
              styles.deleteButton,
              (!confirmed || isDeleting) && styles.disabled,
              pressed && styles.pressed,
            ]}
          >
            {isDeleting ? (
              <ActivityIndicator color={COLORS.white} />
            ) : (
              <Text style={styles.deleteButtonText}>Konto endgültig löschen</Text>
            )}
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: s(20), paddingBottom: sv(16) },
  backButton: { width: s(44), height: s(44), alignItems: 'center', justifyContent: 'center', marginRight: s(10), borderRadius: s(22), borderWidth: 1, borderColor: COLORS.goldBorder, backgroundColor: COLORS.darkCard },
  title: { color: COLORS.paleGold, fontSize: sf(25), fontWeight: '900' },
  content: { paddingHorizontal: s(18), paddingTop: sv(4) },
  card: { marginBottom: sv(14), padding: s(16), borderRadius: s(20), borderWidth: 1, borderColor: COLORS.goldBorder, backgroundColor: COLORS.darkCard },
  subscriptionCard: { borderColor: COLORS.borderMid },
  cardTitle: { marginBottom: sv(10), color: COLORS.softGold, fontSize: sf(16), fontWeight: '800' },
  cardTitleInline: { flex: 1, marginLeft: s(8), color: COLORS.softGold, fontSize: sf(15), fontWeight: '800' },
  itemRow: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: sv(8) },
  itemText: { flex: 1, marginLeft: s(8), color: COLORS.textSecondary, fontSize: sf(13), lineHeight: sf(19) },
  text: { color: COLORS.textSecondary, fontSize: sf(13), lineHeight: sf(19) },
  hint: { marginTop: sv(4), color: COLORS.textDim, fontSize: sf(11.5), lineHeight: sf(17) },
  input: { minHeight: sv(50), marginTop: sv(12), paddingHorizontal: s(15), borderRadius: s(15), borderWidth: 1, borderColor: COLORS.borderMid, backgroundColor: COLORS.backgroundDeep, color: COLORS.textPrimary, fontSize: sf(15), fontWeight: '800', letterSpacing: 1 },
  errorText: { marginTop: sv(10), color: COLORS.errorLight, fontSize: sf(12), lineHeight: sf(17) },
  secondaryButton: { minHeight: sv(44), marginTop: sv(12), alignItems: 'center', justifyContent: 'center', borderRadius: s(14), borderWidth: 1, borderColor: COLORS.goldBorder },
  secondaryButtonText: { color: COLORS.softGold, fontSize: sf(13), fontWeight: '800' },
  deleteButton: { minHeight: sv(50), marginTop: sv(14), alignItems: 'center', justifyContent: 'center', borderRadius: s(15), backgroundColor: COLORS.error },
  deleteButtonText: { color: COLORS.white, fontSize: sf(14), fontWeight: '900' },
  disabled: { opacity: 0.45 },
  pressed: { opacity: 0.76 },
});
