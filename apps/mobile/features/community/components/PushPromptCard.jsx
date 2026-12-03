import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { shouldShowPushPrompt } from '../push/notificationRoutes';
import {
  dismissPushPrompt,
  getPromptDismissedAt,
  getPushPermissionStatus,
  registerPushToken,
  requestPushPermission,
} from '../push/pushNotifications';
import { communityStyles } from '../styles/communityStyles';

/** Soft prompt before the system permission dialog. Never shown at app start. */
export default function PushPromptCard({ hasCommunityActivity }) {
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      const [permissionStatus, dismissedAt] = await Promise.all([getPushPermissionStatus(), getPromptDismissedAt()]);
      if (active) setVisible(shouldShowPushPrompt({ permissionStatus, dismissedAt, hasCommunityActivity }));
    })();
    return () => {
      active = false;
    };
  }, [hasCommunityActivity]);

  const enable = useCallback(async () => {
    setBusy(true);
    const status = await requestPushPermission();
    if (status === 'granted') await registerPushToken();
    setBusy(false);
    setVisible(false);
  }, []);

  const later = useCallback(async () => {
    setVisible(false);
    await dismissPushPrompt();
  }, []);

  if (!visible) return null;

  return (
    <View style={communityStyles.card}>
      <View style={communityStyles.row}>
        <Ionicons name="notifications-outline" size={s(22)} color={COLORS.softGold} />
        <View style={communityStyles.rowText}>
          <Text style={communityStyles.rowTitle}>Benachrichtigungen aktivieren</Text>
          <Text style={styles.text}>Erfahre sofort, wenn dir Freunde schreiben oder dich hinzufügen.</Text>
        </View>
      </View>
      <View style={styles.actions}>
        <Pressable onPress={later} disabled={busy} style={styles.secondary} accessibilityRole="button">
          <Text style={styles.secondaryText}>Später</Text>
        </Pressable>
        <Pressable onPress={enable} disabled={busy} style={styles.primary} accessibilityRole="button">
          <Text style={styles.primaryText}>{busy ? '…' : 'Aktivieren'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  text: {
    color: COLORS.textDim,
    fontSize: sf(12),
    lineHeight: sf(17),
    marginTop: sv(2),
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: sv(10),
  },
  secondary: {
    paddingHorizontal: s(14),
    paddingVertical: sv(8),
  },
  secondaryText: {
    color: COLORS.textDim,
    fontSize: sf(14),
    fontWeight: '700',
  },
  primary: {
    paddingHorizontal: s(16),
    paddingVertical: sv(8),
    borderRadius: s(12),
    backgroundColor: COLORS.gold,
    marginLeft: s(8),
  },
  primaryText: {
    color: COLORS.background,
    fontSize: sf(14),
    fontWeight: '800',
  },
});
