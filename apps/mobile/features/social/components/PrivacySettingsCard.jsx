import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import { getCommunityErrorMessage } from '../../community/utils/communityErrors';
import { getSocialSettings, updateSocialSettings } from '../services/socialApi';

const STORY_REPLY_OPTIONS = [
  { value: 'everyone', label: 'Alle' },
  { value: 'following', label: 'Denen ich folge' },
  { value: 'off', label: 'Niemand' },
];

const TAG_OPTIONS = [
  { value: 'everyone', label: 'Alle' },
  { value: 'following', label: 'Denen ich folge' },
  { value: 'off', label: 'Niemand' },
];

const SHOWCASE_OPTIONS = [
  { value: 'everyone', label: 'Alle' },
  { value: 'followers', label: 'Nur Follower' },
];

/** "Privates Profil" switch, "Story-Antworten von" (S18b) and "Wer darf mich markieren" (S20)
 * for the settings screen (rendered only while Social is available). */
export default function PrivacySettingsCard({ cardStyle }) {
  const [isPrivate, setIsPrivate] = useState(null);
  const [storyReplies, setStoryReplies] = useState(null);
  const [tagPermission, setTagPermission] = useState(null);
  const [showcaseVisibility, setShowcaseVisibility] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    getSocialSettings()
      .then((settings) => { if (mountedRef.current) { setIsPrivate(settings.isPrivate); setStoryReplies(settings.storyReplies); setTagPermission(settings.tagPermission); setShowcaseVisibility(settings.showcaseVisibility); } })
      .catch((err) => { if (mountedRef.current) setError(getCommunityErrorMessage(err, 'Einstellung konnte nicht geladen werden.')); });
    return () => { mountedRef.current = false; };
  }, []);

  const save = useCallback(async (changes) => {
    setSaving(true);
    setError(null);
    try {
      const settings = await updateSocialSettings(changes);
      if (mountedRef.current) {
        setIsPrivate(settings.isPrivate);
        setStoryReplies(settings.storyReplies);
        setTagPermission(settings.tagPermission);
        setShowcaseVisibility(settings.showcaseVisibility);
      }
    } catch (err) {
      if (mountedRef.current) setError(getCommunityErrorMessage(err, 'Einstellung konnte nicht gespeichert werden.'));
    } finally {
      if (mountedRef.current) setSaving(false);
    }
  }, []);

  const handleChange = useCallback((next) => {
    if (saving || isPrivate === null) return;
    if (!next) {
      Alert.alert(
        'Profil öffentlich machen?',
        'Alle können dann deine Beiträge, Stories und Follower sehen. Offene Follow-Anfragen werden automatisch bestätigt.',
        [
          { text: 'Abbrechen', style: 'cancel' },
          { text: 'Öffentlich machen', onPress: () => { void save({ isPrivate: false }); } },
        ],
      );
      return;
    }
    void save({ isPrivate: true });
  }, [isPrivate, save, saving]);

  return (
    <View style={cardStyle}>
      <View style={styles.row}>
        <View style={styles.text}>
          <Text style={styles.label}>Privates Profil</Text>
          <Text style={styles.hint}>
            Nur Personen, die du bestätigst, sehen deine Beiträge, Stories und Follower.
          </Text>
        </View>
        {isPrivate === null && !error ? (
          <ActivityIndicator color={COLORS.softGold} />
        ) : (
          <Switch
            value={isPrivate === true}
            onValueChange={handleChange}
            disabled={saving || isPrivate === null}
            trackColor={{ false: COLORS.borderMid, true: COLORS.mutedGold }}
            thumbColor={isPrivate ? COLORS.gold : COLORS.textSecondary}
            accessibilityLabel="Privates Profil"
          />
        )}
      </View>
      <View style={styles.divider} />
      <OptionGroup
        label="Story-Antworten von"
        hint="Wer auf deine Stories antworten darf. Antworten von Personen, die nicht deine Freunde sind, landen als Anfrage im Chat."
        options={STORY_REPLY_OPTIONS}
        value={storyReplies}
        disabled={saving}
        onChange={(value) => { void save({ storyReplies: value }); }}
      />
      <View style={styles.divider} />
      <OptionGroup
        label="Wer darf mich markieren"
        hint="Gilt für Markierungen auf Fotos und @-Erwähnungen. Du kannst dich jederzeit selbst aus einem Beitrag entfernen."
        options={TAG_OPTIONS}
        value={tagPermission}
        disabled={saving}
        onChange={(value) => { void save({ tagPermission: value }); }}
      />
      <View style={styles.divider} />
      <OptionGroup
        label="Ziel, Erfolge & Top 5 sehen"
        hint="Wer die Karten auf deinem Profil sehen darf. Blockierte Personen sehen sie nie."
        options={SHOWCASE_OPTIONS}
        value={showcaseVisibility}
        disabled={saving}
        onChange={(value) => { void save({ showcaseVisibility: value }); }}
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

function OptionGroup({ label, hint, options, value, disabled, onChange }) {
  const locked = disabled || value === null;
  return (
    <View style={styles.block}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.hint}>{hint}</Text>
      <View style={styles.options} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {options.map((option) => {
          const active = value === option.value;
          return (
            <Pressable
              key={option.value}
              onPress={() => { if (!active && !locked) onChange(option.value); }}
              disabled={locked}
              style={({ pressed }) => [styles.option, active && styles.optionActive, pressed && styles.pressed]}
              accessibilityRole="radio"
              accessibilityState={{ selected: active, disabled: locked }}
              accessibilityLabel={`${label}: ${option.label}`}
            >
              <Text style={[styles.optionText, active && styles.optionTextActive]} numberOfLines={2}>{option.label}</Text>
            </Pressable>
          );
        })}
      </View>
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
  block: { paddingHorizontal: s(16), paddingVertical: sv(12) },
  options: { flexDirection: 'row', gap: s(8), marginTop: sv(10) },
  option: {
    flex: 1,
    minHeight: sv(36),
    paddingVertical: sv(4),
    borderRadius: s(10),
    borderWidth: 1,
    borderColor: COLORS.borderMid,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: s(6),
  },
  optionActive: { borderColor: COLORS.gold, backgroundColor: COLORS.toolsCard },
  optionText: { color: COLORS.textDim, fontSize: sf(12.5), fontWeight: '700', textAlign: 'center' },
  optionTextActive: { color: COLORS.gold },
  pressed: { opacity: 0.75 },
  error: { color: COLORS.errorLight, fontSize: sf(11.5), paddingHorizontal: s(16), paddingBottom: sv(12) },
});
