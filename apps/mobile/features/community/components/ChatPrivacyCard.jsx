import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, View } from 'react-native';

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

const MESSAGE_OPTIONS = [
  { value: 'everyone', label: 'Alle' },
  { value: 'following', label: 'Denen ich folge' },
  { value: 'friends', label: 'Nur Freunde' },
];

const MESSAGE_HINTS = {
  everyone: 'Freunde und Leute, denen du folgst, landen in deinen Chats. Alle anderen landen als Nachrichtenanfrage.',
  following: 'Freunde und Leute, denen du folgst, können dir schreiben. Andere können dich nicht anschreiben.',
  friends: 'Nur deine Freunde können dir schreiben. Bestehende Chats bleiben.',
};

/** B8: "Wer darf mir schreiben" as three chips. */
function PermissionRow({ value, disabled, loading, onChange }) {
  return (
    <View style={styles.permission}>
      <Text style={styles.label}>Wer darf mir schreiben</Text>
      <Text style={styles.hint}>{MESSAGE_HINTS[value] ?? MESSAGE_HINTS.everyone}</Text>
      {loading ? (
        <ActivityIndicator color={COLORS.softGold} style={styles.permissionLoading} />
      ) : (
        <View style={styles.options} accessibilityRole="radiogroup" accessibilityLabel="Wer darf mir schreiben">
          {MESSAGE_OPTIONS.map((option) => {
            const active = option.value === value;
            return (
              <Pressable
                key={option.value}
                onPress={() => { if (!active) onChange(option.value); }}
                disabled={disabled}
                style={[styles.option, active && styles.optionActive]}
                accessibilityRole="radio"
                accessibilityState={{ selected: active, disabled }}
                accessibilityLabel={`Wer darf mir schreiben: ${option.label}`}
              >
                <Text style={[styles.optionText, active && styles.optionTextActive]} numberOfLines={2}>{option.label}</Text>
              </Pressable>
            );
          })}
        </View>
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
      <PermissionRow
        value={settings?.messagePermission ?? 'everyone'}
        disabled={locked}
        loading={loading}
        onChange={(value) => { void save({ messagePermission: value }); }}
      />
      <View style={styles.divider} />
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
      <View style={styles.divider} />
      <SwitchRow
        label="Mich anderen vorschlagen"
        hint="Du kannst bei anderen unter „Vorschläge für dich“ erscheinen, z. B. bei Freunden deiner Freunde oder Leuten aus deiner Region. Gefunden werden über die Suche kannst du weiterhin."
        value={settings?.allowSuggestions}
        disabled={locked}
        loading={loading}
        onChange={(value) => { void save({ allowSuggestions: value }); }}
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
  permission: { paddingHorizontal: s(16), paddingVertical: sv(12) },
  permissionLoading: { marginTop: sv(10), alignSelf: 'flex-start' },
  options: { flexDirection: 'row', gap: s(8), marginTop: sv(10) },
  option: {
    flex: 1,
    minHeight: sv(36),
    paddingVertical: sv(4),
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: s(6),
    borderRadius: s(10),
    borderWidth: 1,
    borderColor: COLORS.borderMid,
  },
  optionActive: { borderColor: COLORS.gold, backgroundColor: COLORS.toolsCard },
  optionText: { color: COLORS.textDim, fontSize: sf(12.5), fontWeight: '700', textAlign: 'center' },
  optionTextActive: { color: COLORS.gold },
  divider: { height: 1, backgroundColor: COLORS.borderDeep, marginHorizontal: s(16) },
  error: { color: COLORS.errorLight, fontSize: sf(11.5), paddingHorizontal: s(16), paddingBottom: sv(12) },
});
