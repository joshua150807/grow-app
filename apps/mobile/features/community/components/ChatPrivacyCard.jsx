import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Switch, Text, View } from 'react-native';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import { getCommunitySettings, updateCommunitySettings } from '../services/conversationApi';
import { getCommunityErrorMessage } from '../utils/communityErrors';

function SwitchRow({ label, hint, value, disabled, loading, onChange }) {
  return (
    <View style={styles.row}>
      <View style={styles.text}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.hint}>{hint}</Text>
      </View>
      {loading ? (
        <ActivityIndicator color={COLORS.softGold} />
      ) : (
        <Switch
          value={value === true}
          onValueChange={onChange}
          disabled={disabled}
          trackColor={{ false: COLORS.borderMid, true: COLORS.mutedGold }}
          thumbColor={value ? COLORS.gold : COLORS.textSecondary}
          accessibilityLabel={label}
        />
      )}
    </View>
  );
}

/**
 * B1: "Online-Status zeigen" and "Lesebestätigungen". Both are mutual (whoever switches
 * one off also sees it from nobody) and on by default. The backend applies them.
 */
export default function ChatPrivacyCard({ cardStyle }) {
  const [settings, setSettings] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    getCommunitySettings()
      .then((next) => { if (mountedRef.current) setSettings(next); })
      .catch((err) => { if (mountedRef.current) setError(getCommunityErrorMessage(err, 'Einstellungen konnten nicht geladen werden.')); });
    return () => { mountedRef.current = false; };
  }, []);

  const save = useCallback(async (changes) => {
    setSaving(true);
    setError(null);
    // Optimistic: the switch moves at once, a failure puts it back.
    const previous = settings;
    setSettings((current) => (current ? { ...current, ...changes } : current));
    try {
      const next = await updateCommunitySettings(changes);
      if (mountedRef.current) setSettings(next);
    } catch (err) {
      if (mountedRef.current) {
        setSettings(previous);
        setError(getCommunityErrorMessage(err, 'Einstellung konnte nicht gespeichert werden.'));
      }
    } finally {
      if (mountedRef.current) setSaving(false);
    }
  }, [settings]);

  const loading = settings === null && !error;
  const locked = saving || settings === null;

  return (
    <View style={cardStyle}>
      <SwitchRow
        label="Online-Status zeigen"
        hint="Deine Chat-Kontakte sehen „Gerade aktiv“ oder wann du zuletzt aktiv warst. Wenn du das ausschaltest, siehst du den Status der anderen auch nicht."
        value={settings?.showActivity}
        disabled={locked}
        loading={loading}
        onChange={(value) => { void save({ showActivity: value }); }}
      />
      <View style={styles.divider} />
      <SwitchRow
        label="Lesebestätigungen"
        hint="Andere sehen in 1:1-Chats, wann du ihre Nachrichten gelesen hast. Wenn du das ausschaltest, siehst du es bei anderen auch nicht. In Gruppen gibt es die Haken immer."
        value={settings?.readReceipts}
        disabled={locked}
        loading={loading}
        onChange={(value) => { void save({ readReceipts: value }); }}
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: sv(70),
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: s(16),
    paddingVertical: sv(10),
  },
  text: { flex: 1, marginRight: s(12) },
  label: { color: COLORS.textSecondary, fontSize: sf(14), fontWeight: '700' },
  hint: { color: COLORS.textDim, fontSize: sf(11.5), lineHeight: sf(16), marginTop: sv(3) },
  divider: { height: 1, backgroundColor: COLORS.borderDeep, marginHorizontal: s(16) },
  error: { color: COLORS.errorLight, fontSize: sf(11.5), paddingHorizontal: s(16), paddingBottom: sv(12) },
});
