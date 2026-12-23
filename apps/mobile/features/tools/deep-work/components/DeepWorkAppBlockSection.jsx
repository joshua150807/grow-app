import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, Switch, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../../constants/colors';
import { s } from '../../../../constants/layout';
import { logger } from '../../../../lib/logger';
import {
  getAllowedAppCount,
  getAppBlockEnabled,
  isAppBlockAuthorized,
  isAppBlockAvailable,
  requestAppBlockAuthorization,
  setAppBlockEnabled,
} from '../services/deepWorkAppBlock';
import { styles } from '../styles/deepWorkStyles';
import AllowedAppsPicker from './AllowedAppsPicker';

function formatAllowedApps(count) {
  if (count === 0) return 'Keine';
  return count === 1 ? '1 App' : `${count} Apps`;
}

/** "Andere Apps sperren" und die Auswahl der erlaubten Apps. Unsichtbar ohne Screen Time. */
export default function DeepWorkAppBlockSection({ visible }) {
  const [available] = useState(isAppBlockAvailable);
  const [enabled, setEnabled] = useState(false);
  const [allowedCount, setAllowedCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);

  useEffect(() => {
    if (!available || !visible) return undefined;
    let active = true;
    getAppBlockEnabled()
      .then((saved) => {
        if (!active) return;
        // In den iPhone-Einstellungen kann der Zugriff wieder entzogen worden sein.
        const authorized = isAppBlockAuthorized();
        setEnabled(saved && authorized);
        setAllowedCount(authorized ? getAllowedAppCount() : 0);
        if (saved && !authorized) return setAppBlockEnabled(false);
        return undefined;
      })
      .catch((error) => logger.debug('[DeepWorkAppBlock] Laden fehlgeschlagen:', error?.code ?? 'UNKNOWN'));
    return () => { active = false; };
  }, [available, visible]);

  const handleToggle = useCallback(async (next) => {
    if (busy) return;
    setBusy(true);
    try {
      if (next && !(await requestAppBlockAuthorization())) {
        Alert.alert(
          'Zugriff auf Bildschirmzeit fehlt',
          'Damit Grow während Deep Work andere Apps sperren kann, erlaube den Zugriff in den Einstellungen.',
          [
            { text: 'Abbrechen', style: 'cancel' },
            { text: 'Einstellungen', onPress: () => { void Linking.openSettings(); } },
          ],
        );
        return;
      }
      await setAppBlockEnabled(next);
      setEnabled(next);
      if (next) {
        const count = getAllowedAppCount();
        setAllowedCount(count);
        if (count === 0) setPickerOpen(true);
      }
    } catch (error) {
      logger.debug('[DeepWorkAppBlock] Speichern fehlgeschlagen:', error?.code ?? 'UNKNOWN');
    } finally {
      setBusy(false);
    }
  }, [busy]);

  const closePicker = useCallback(() => {
    setPickerOpen(false);
    setAllowedCount(getAllowedAppCount());
  }, []);

  if (!available) return null;

  return (
    <>
      <Text style={styles.label}>APPS</Text>
      <View style={styles.appBlockCard}>
        <View style={styles.appBlockRow}>
          <View style={styles.appBlockTextWrap}>
            <Text style={styles.appBlockTitle}>Andere Apps sperren</Text>
            <Text style={styles.appBlockHint}>In Pausen und am Ende sind alle Apps frei.</Text>
          </View>
          {busy ? <ActivityIndicator color={COLORS.gold} /> : (
            <Switch
              value={enabled}
              onValueChange={(next) => { void handleToggle(next); }}
              trackColor={{ true: COLORS.gold }}
              accessibilityLabel="Andere Apps sperren"
            />
          )}
        </View>

        {enabled && (
          <Pressable
            style={({ pressed }) => [
              styles.appBlockRow,
              styles.appBlockRowDivider,
              pressed && styles.subtlePressed,
            ]}
            onPress={() => setPickerOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={`Erlaubte Apps: ${formatAllowedApps(allowedCount)}`}
          >
            <View style={styles.appBlockTextWrap}>
              <Text style={styles.appBlockTitle}>Erlaubte Apps</Text>
            </View>
            <Text style={styles.appBlockValue}>{formatAllowedApps(allowedCount)}</Text>
            <Ionicons name="chevron-forward" size={s(16)} color={COLORS.textMuted} />
          </Pressable>
        )}
      </View>

      {pickerOpen && <AllowedAppsPicker onSelectionChange={setAllowedCount} onClose={closePicker} />}
    </>
  );
}
