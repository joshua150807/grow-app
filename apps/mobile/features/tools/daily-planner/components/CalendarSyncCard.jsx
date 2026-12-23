import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../../constants/colors';
import { s, sf, sv } from '../../../../constants/layout';
import { logger } from '../../../../lib/logger';
import {
  connectPlannerCalendar,
  disconnectPlannerCalendar,
  getPlannerCalendarStatus,
  setPlannerTargetCalendar,
  subscribeCalendarSync,
} from '../services/calendarSync';

/** Schalter "Mit Kalender abgleichen" und die Wahl, wohin Grow-Termine eingetragen werden. */
export function CalendarSyncCard({ userId }) {
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);
  const [choosing, setChoosing] = useState(false);

  useEffect(() => {
    let active = true;
    const load = () => {
      getPlannerCalendarStatus(userId)
        .then((next) => { if (active) setStatus(next); })
        .catch((error) => logger.debug('[PlannerCalendarSync] Status:', error?.code ?? 'UNKNOWN'));
    };
    load();
    const unsubscribe = subscribeCalendarSync(load);
    return () => {
      active = false;
      unsubscribe();
    };
  }, [userId]);

  const handleToggle = useCallback(async (next) => {
    if (busy) return;
    setBusy(true);
    try {
      if (!next) {
        await disconnectPlannerCalendar(userId);
      } else if (!(await connectPlannerCalendar(userId))) {
        Alert.alert(
          'Zugriff auf Kalender fehlt',
          'Damit Grow deine Termine abgleichen kann, erlaube in den Einstellungen den vollen Zugriff auf deinen Kalender.',
          [
            { text: 'Abbrechen', style: 'cancel' },
            { text: 'Einstellungen', onPress: () => { void Linking.openSettings(); } },
          ],
        );
      }
    } catch (error) {
      logger.debug('[PlannerCalendarSync] Umschalten:', error?.code ?? 'UNKNOWN');
      Alert.alert('Kalender nicht verbunden', 'Bitte versuche es noch einmal.');
    } finally {
      setBusy(false);
    }
  }, [busy, userId]);

  const chooseTarget = useCallback((calendarId) => {
    setChoosing(false);
    setPlannerTargetCalendar(userId, calendarId)
      .catch((error) => logger.debug('[PlannerCalendarSync] Kalenderwahl:', error?.code ?? 'UNKNOWN'));
  }, [userId]);

  if (!status?.available) return null;
  const target = status.calendars.find((item) => item.id === status.targetId);

  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <Ionicons name="sync" size={s(20)} color={COLORS.gold} />
        <View style={styles.textWrap}>
          <Text style={styles.title}>Mit Kalender abgleichen</Text>
          <Text style={styles.hint}>
            {status.connected
              ? 'Termine erscheinen in Grow und in deinem Kalender.'
              : 'Zeigt Termine aus Apple oder Google Kalender und trägt deine Grow-Termine dort ein.'}
          </Text>
        </View>
        {busy ? <ActivityIndicator color={COLORS.gold} /> : (
          <Switch
            value={status.connected}
            onValueChange={(next) => { void handleToggle(next); }}
            trackColor={{ true: COLORS.gold }}
            accessibilityLabel="Mit Kalender abgleichen"
          />
        )}
      </View>

      {status.connected && target && (
        <Pressable
          style={({ pressed }) => [styles.row, styles.divider, pressed && styles.pressed]}
          onPress={() => setChoosing((open) => !open)}
          accessibilityRole="button"
          accessibilityState={{ expanded: choosing }}
        >
          <Text style={[styles.title, styles.textWrap]}>Neue Termine in</Text>
          <Text style={styles.value} numberOfLines={1}>{target.title}</Text>
          <Ionicons name={choosing ? 'chevron-up' : 'chevron-down'} size={s(16)} color={COLORS.textMuted} />
        </Pressable>
      )}

      {status.connected && choosing && status.calendars.map((item) => (
        <Pressable
          key={item.id}
          style={({ pressed }) => [styles.row, styles.divider, pressed && styles.pressed]}
          onPress={() => chooseTarget(item.id)}
          accessibilityRole="radio"
          accessibilityState={{ checked: item.id === status.targetId }}
        >
          <View style={[styles.dot, { backgroundColor: item.color ?? COLORS.gold }]} />
          <View style={styles.textWrap}>
            <Text style={styles.title} numberOfLines={1}>{item.title}</Text>
            {item.accountName ? <Text style={styles.hint} numberOfLines={1}>{item.accountName}</Text> : null}
          </View>
          {item.id === status.targetId && <Ionicons name="checkmark" size={s(18)} color={COLORS.gold} />}
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginTop: sv(18),
    borderRadius: s(16),
    borderWidth: 1,
    borderColor: COLORS.goldBorder,
    backgroundColor: 'rgba(0,0,0,0.48)',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(12),
    minHeight: sv(52),
    paddingHorizontal: s(14),
    paddingVertical: sv(10),
  },
  divider: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.07)',
  },
  textWrap: {
    flex: 1,
  },
  title: {
    color: COLORS.white,
    fontSize: sf(14),
    fontWeight: '700',
  },
  hint: {
    color: COLORS.textSecondary,
    fontSize: sf(12),
    marginTop: sv(2),
  },
  value: {
    maxWidth: s(150),
    color: COLORS.gold,
    fontSize: sf(14),
    fontWeight: '600',
  },
  dot: {
    width: s(10),
    height: s(10),
    borderRadius: s(5),
  },
  pressed: {
    opacity: 0.76,
  },
});
