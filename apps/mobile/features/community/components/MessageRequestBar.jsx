import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import { blockUser } from '../services/communityApi';
import { acceptMessageRequest, declineMessageRequest } from '../services/conversationApi';
import { getCommunityErrorMessage } from '../utils/communityErrors';

/**
 * Shown instead of the composer while someone else's message request waits for an answer (S18b).
 * Accept turns it into an ordinary chat (no friendship), Delete hides it, Block/Report stops it.
 */
export default function MessageRequestBar({ conversation, onAccepted, onGone, onReport }) {
  const [busy, setBusy] = useState(null);
  const username = conversation?.peer?.username ? `@${conversation.peer.username}` : 'Diese Person';

  const run = useCallback(async (kind, operation, after) => {
    setBusy(kind);
    try {
      const result = await operation();
      after?.(result);
    } catch (err) {
      Alert.alert('Fehler', getCommunityErrorMessage(err, 'Das hat nicht geklappt. Bitte versuch es erneut.'));
    } finally {
      setBusy(null);
    }
  }, []);

  const accept = useCallback(() => run('accept', () => acceptMessageRequest(conversation.id), onAccepted), [conversation, onAccepted, run]);

  const decline = useCallback(() => {
    Alert.alert('Anfrage löschen?', `${username} erfährt davon nichts. Eine neue Anfrage von dieser Person kommt frühestens in 30 Tagen. Willst du gar nichts mehr von ihr hören, blockiere sie.`, [
      { text: 'Abbrechen', style: 'cancel' },
      { text: 'Löschen', style: 'destructive', onPress: () => { void run('decline', () => declineMessageRequest(conversation.id), onGone); } },
    ]);
  }, [conversation, onGone, run, username]);

  const block = useCallback(() => {
    if (!conversation?.peer?.id) return;
    Alert.alert(`${username} blockieren?`, 'Ihr könnt euch dann keine Nachrichten mehr schicken und seht eure Inhalte nicht mehr.', [
      { text: 'Abbrechen', style: 'cancel' },
      { text: 'Melden', onPress: () => onReport?.() },
      { text: 'Blockieren', style: 'destructive', onPress: () => { void run('block', () => blockUser(conversation.peer.id), onGone); } },
    ]);
  }, [conversation, onGone, onReport, run, username]);

  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>{username} möchte dir schreiben</Text>
      <Text style={styles.hint}>Ihr seid nicht befreundet. Nimmst du an, könnt ihr chatten, ohne befreundet zu sein. Bis dahin sieht {username} nicht, ob du die Nachrichten gelesen hast.</Text>
      <View style={styles.row}>
        <Action label="Blockieren" tone="danger" onPress={block} busy={busy === 'block'} disabled={Boolean(busy)} />
        <Action label="Löschen" onPress={decline} busy={busy === 'decline'} disabled={Boolean(busy)} />
        <Action label="Annehmen" tone="primary" onPress={accept} busy={busy === 'accept'} disabled={Boolean(busy)} />
      </View>
    </View>
  );
}

function Action({ label, tone, onPress, busy, disabled }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [styles.action, tone === 'primary' && styles.primary, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      {busy ? (
        <ActivityIndicator color={tone === 'primary' ? COLORS.background : COLORS.softGold} />
      ) : (
        <Text style={[styles.actionText, tone === 'primary' && styles.primaryText, tone === 'danger' && styles.dangerText]}>{label}</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginHorizontal: s(14),
    marginBottom: sv(10),
    paddingHorizontal: s(16),
    paddingTop: sv(14),
    paddingBottom: sv(14),
    borderRadius: s(20),
    borderWidth: 1.2,
    borderColor: 'rgba(231,201,138,0.45)',
    backgroundColor: '#150E19',
  },
  title: { color: COLORS.white, fontSize: sf(17), fontWeight: '700', textAlign: 'center' },
  hint: { color: '#BDB6C2', fontSize: sf(13), lineHeight: sf(18), textAlign: 'center', marginTop: sv(4) },
  row: { flexDirection: 'row', gap: s(8), marginTop: sv(14) },
  action: {
    flex: 1,
    minHeight: sv(44),
    borderRadius: s(13),
    borderWidth: 1.2,
    borderColor: 'rgba(231,201,138,0.6)',
    backgroundColor: '#0B080D',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary: { backgroundColor: '#D9B46C', borderColor: '#F3D99A' },
  pressed: { opacity: 0.75 },
  actionText: { color: COLORS.softGold, fontSize: sf(15), fontWeight: '700' },
  primaryText: { color: '#1A1206' },
  dangerText: { color: COLORS.errorLight },
});
