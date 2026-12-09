import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import {
  formatScheduleTime,
  getDefaultCustomScheduleDate,
  getSchedulePresets,
  isValidScheduleDate,
} from '../utils/scheduledMessages';

/**
 * Opened by a long press on the send button: pick when the typed message is sent.
 * onSchedule(date) resolves to null on success or a German error message.
 */
export default function ScheduleMessageSheet({ visible, messagePreview, onSchedule, onClose }) {
  const [customDate, setCustomDate] = useState(null);
  const [androidStep, setAndroidStep] = useState(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    if (!visible) return;
    setNow(new Date());
    setCustomDate(null);
    setAndroidStep(null);
    setPending(false);
    setError(null);
  }, [visible]);

  const submit = async (date) => {
    if (pending) return;
    if (!isValidScheduleDate(date, new Date())) {
      setError('Wähle einen Zeitpunkt zwischen einer Minute und einem Jahr ab jetzt.');
      return;
    }
    setPending(true);
    setError(null);
    const message = await onSchedule(date);
    setPending(false);
    if (message) setError(message);
  };

  const openCustom = () => {
    const start = getDefaultCustomScheduleDate(new Date());
    setCustomDate(start);
    // Android has no combined date+time picker: date dialog first, then time.
    if (Platform.OS === 'android') setAndroidStep('date');
  };

  const onAndroidChange = (event, selected) => {
    if (event?.type === 'dismissed' || !selected) {
      setAndroidStep(null);
      return;
    }
    if (androidStep === 'date') {
      const next = new Date(customDate);
      next.setFullYear(selected.getFullYear(), selected.getMonth(), selected.getDate());
      setCustomDate(next);
      setAndroidStep('time');
    } else {
      const next = new Date(customDate);
      next.setHours(selected.getHours(), selected.getMinutes(), 0, 0);
      setCustomDate(next);
      setAndroidStep(null);
    }
  };

  const presets = getSchedulePresets(now);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Schließen" />
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <Text style={styles.title}>Nachricht planen</Text>
          {messagePreview ? <Text style={styles.preview} numberOfLines={2}>„{messagePreview}“</Text> : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}

          {customDate === null ? (
            <>
              {presets.map((preset) => (
                <Pressable
                  key={preset.key}
                  disabled={pending}
                  onPress={() => submit(preset.date)}
                  style={({ pressed }) => [styles.option, pressed && styles.pressed]}
                  accessibilityRole="button"
                >
                  <Ionicons name="time-outline" size={s(18)} color={COLORS.gold} />
                  <Text style={styles.optionText}>{preset.key === 'in1h' ? `${preset.label} (${formatScheduleTime(preset.date, now)})` : preset.label}</Text>
                </Pressable>
              ))}
              <Pressable
                disabled={pending}
                onPress={openCustom}
                style={({ pressed }) => [styles.option, pressed && styles.pressed]}
                accessibilityRole="button"
              >
                <Ionicons name="calendar-outline" size={s(18)} color={COLORS.gold} />
                <Text style={styles.optionText}>Datum und Uhrzeit wählen</Text>
              </Pressable>
            </>
          ) : (
            <>
              {Platform.OS === 'ios' ? (
                <DateTimePicker
                  value={customDate}
                  mode="datetime"
                  display="spinner"
                  minimumDate={new Date(Date.now() + 60_000)}
                  onChange={(_event, selected) => { if (selected) setCustomDate(selected); }}
                  themeVariant="dark"
                  accentColor={COLORS.gold}
                  locale="de-DE"
                />
              ) : (
                <>
                  <Pressable onPress={() => setAndroidStep('date')} style={styles.option} accessibilityRole="button">
                    <Ionicons name="calendar-outline" size={s(18)} color={COLORS.gold} />
                    <Text style={styles.optionText}>{formatScheduleTime(customDate, now)}</Text>
                  </Pressable>
                  {androidStep ? (
                    <DateTimePicker
                      value={customDate}
                      mode={androidStep}
                      is24Hour
                      minimumDate={androidStep === 'date' ? new Date() : undefined}
                      onChange={onAndroidChange}
                    />
                  ) : null}
                </>
              )}
              <Pressable
                disabled={pending}
                onPress={() => submit(customDate)}
                style={({ pressed }) => [styles.primary, pressed && styles.pressed, pending && styles.disabled]}
                accessibilityRole="button"
              >
                {pending
                  ? <ActivityIndicator color={COLORS.background} />
                  : <Text style={styles.primaryText}>Planen für {formatScheduleTime(customDate, now)}</Text>}
              </Pressable>
            </>
          )}

          <Pressable onPress={onClose} style={styles.cancel} accessibilityRole="button">
            <Text style={styles.cancelText}>Abbrechen</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.6)' },
  sheet: {
    backgroundColor: COLORS.background,
    borderTopLeftRadius: s(22),
    borderTopRightRadius: s(22),
    borderWidth: 1,
    borderColor: COLORS.borderDeep,
    paddingHorizontal: s(18),
    paddingTop: sv(10),
    paddingBottom: sv(30),
  },
  handle: {
    alignSelf: 'center', width: s(40), height: sv(4), borderRadius: s(2),
    backgroundColor: COLORS.borderDeep, marginBottom: sv(12),
  },
  title: { color: COLORS.white, fontSize: sf(17), fontWeight: '700', marginBottom: sv(6) },
  preview: { color: COLORS.textDim, fontSize: sf(13), marginBottom: sv(10) },
  error: { color: '#ff6b6b', fontSize: sf(13), marginBottom: sv(8) },
  option: {
    flexDirection: 'row', alignItems: 'center', paddingVertical: sv(13),
    borderBottomWidth: 1, borderBottomColor: COLORS.borderDeep,
  },
  optionText: { color: COLORS.white, fontSize: sf(15), marginLeft: s(12) },
  primary: {
    marginTop: sv(14), borderRadius: s(14), paddingVertical: sv(13),
    alignItems: 'center', backgroundColor: COLORS.gold,
  },
  primaryText: { color: COLORS.background, fontSize: sf(15), fontWeight: '700' },
  cancel: { alignItems: 'center', paddingVertical: sv(14), marginTop: sv(4) },
  cancelText: { color: COLORS.textDim, fontSize: sf(15) },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.6 },
});
