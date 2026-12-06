import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Switch, Text, View } from 'react-native';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import { getCommunityErrorMessage } from '../../community/utils/communityErrors';
import { getSocialSettings, updateSocialSettings } from '../services/socialApi';

/** "Privates Profil" switch for the settings screen (rendered only while Social is available). */
export default function PrivacySettingsCard({ cardStyle }) {
  const [isPrivate, setIsPrivate] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    getSocialSettings()
      .then((settings) => { if (mountedRef.current) setIsPrivate(settings.isPrivate); })
      .catch((err) => { if (mountedRef.current) setError(getCommunityErrorMessage(err, 'Einstellung konnte nicht geladen werden.')); });
    return () => { mountedRef.current = false; };
  }, []);

  const save = useCallback(async (next) => {
    setSaving(true);
    setError(null);
    try {
      const settings = await updateSocialSettings({ isPrivate: next });
      if (mountedRef.current) setIsPrivate(settings.isPrivate);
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
          { text: 'Öffentlich machen', onPress: () => { void save(false); } },
        ],
      );
      return;
    }
    void save(true);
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
  error: { color: COLORS.errorLight, fontSize: sf(11.5), paddingHorizontal: s(16), paddingBottom: sv(12) },
});
