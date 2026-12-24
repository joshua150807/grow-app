import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { usePreventRemove } from 'expo-router/react-navigation';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import { PROFILE_THEME } from '../../social/components/profile/profileTheme';
import { RECOMMENDATION_TYPES, SHOWCASE_LIMITS, getShowcase, saveMyShowcase } from '../../social/services/profileExtrasApi';
import {
  draftToShowcase,
  emptyEntry,
  emptyRecommendation,
  getShowcaseSaveErrorMessage,
  moveItem,
  normalizeLinkInput,
  toDraft,
  validateDraft,
} from '../../social/utils/showcaseForm';
import { useProfile } from '../hooks/useProfile';

function Field({ label, value, onChangeText, placeholder, maxLength, multiline = false, error, keyboardType, autoCapitalize = 'sentences', onBlur }) {
  return (
    <View style={styles.field}>
      <View style={styles.fieldHead}>
        <Text style={styles.fieldLabel}>{label}</Text>
        {maxLength ? <Text style={styles.count}>{String(value ?? '').length}/{maxLength}</Text> : null}
      </View>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        onBlur={onBlur}
        placeholder={placeholder}
        placeholderTextColor={COLORS.textFaint}
        maxLength={maxLength}
        multiline={multiline}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        autoCorrect={autoCapitalize !== 'none'}
        style={[styles.input, multiline && styles.inputMultiline, Boolean(error) && styles.inputError]}
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

function Section({ icon, title, hint, children, action }) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <MaterialCommunityIcons name={icon} size={s(28)} color={PROFILE_THEME.goldMid} />
        <View style={styles.sectionText}>
          <Text style={styles.sectionTitle}>{title}</Text>
          {hint ? <Text style={styles.sectionHint}>{hint}</Text> : null}
        </View>
      </View>
      {children}
      {action}
    </View>
  );
}

function ItemControls({ index, count, onMove, onRemove, removeLabel }) {
  return (
    <View style={styles.controls}>
      <Pressable onPress={() => onMove(index, -1)} disabled={index === 0} hitSlop={s(6)} accessibilityRole="button" accessibilityLabel="Nach oben">
        <Ionicons name="chevron-up" size={s(20)} color={index === 0 ? COLORS.borderMid : PROFILE_THEME.goldText} />
      </Pressable>
      <Pressable onPress={() => onMove(index, 1)} disabled={index === count - 1} hitSlop={s(6)} accessibilityRole="button" accessibilityLabel="Nach unten">
        <Ionicons name="chevron-down" size={s(20)} color={index === count - 1 ? COLORS.borderMid : PROFILE_THEME.goldText} />
      </Pressable>
      <Pressable onPress={onRemove} hitSlop={s(6)} accessibilityRole="button" accessibilityLabel={removeLabel}>
        <Ionicons name="trash-outline" size={s(19)} color={COLORS.errorLight} />
      </Pressable>
    </View>
  );
}

function AddButton({ label, onPress, disabled }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => [styles.addButton, disabled && styles.disabled, pressed && styles.pressed]}
    >
      <Ionicons name="add" size={s(18)} color={PROFILE_THEME.goldText} />
      <Text style={styles.addText}>{label}</Text>
    </Pressable>
  );
}

/**
 * "Mein Ziel", "Meine Erfolge" and "Meine Top 5" (Profil-Redesign). Everything is optional; an empty
 * section hides its card on the profile. Saving replaces all three at once.
 */
export default function ProfileShowcaseEditScreen() {
  const insets = useSafeAreaInsets();
  const { id: userId } = useProfile();
  const [draft, setDraft] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const [showErrors, setShowErrors] = useState(false);
  const initialRef = useRef('');
  const savedRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const load = useCallback(async () => {
    if (!userId) return;
    setLoadError(null);
    try {
      const showcase = await getShowcase(userId);
      if (!mountedRef.current) return;
      const next = toDraft(showcase);
      initialRef.current = JSON.stringify(draftToShowcase(next));
      setDraft(next);
    } catch {
      if (mountedRef.current) setLoadError('Deine Karten konnten nicht geladen werden.');
    }
  }, [userId]);

  useEffect(() => { void load(); }, [load]);

  const errors = useMemo(() => (draft ? validateDraft(draft) : {}), [draft]);
  const visibleErrors = showErrors ? errors : {};
  const dirty = Boolean(draft) && JSON.stringify(draftToShowcase(draft)) !== initialRef.current;

  // Unsaved changes: ask before leaving (back button and swipe). Since expo-router 58 the blocked
  // action only goes through via `repeat()`, which lifts the guard first; dispatching the same
  // action again would be blocked again.
  usePreventRemove(dirty, ({ repeat }) => {
    if (savedRef.current) {
      repeat();
      return;
    }
    Alert.alert('Änderungen verwerfen?', 'Deine Änderungen an Ziel, Erfolgen und Top 5 sind noch nicht gespeichert.', [
      { text: 'Weiter bearbeiten', style: 'cancel' },
      { text: 'Verwerfen', style: 'destructive', onPress: repeat },
    ]);
  });

  const update = useCallback((recipe) => {
    setSaveError(null);
    setDraft((current) => (current ? recipe(current) : current));
  }, []);

  const save = useCallback(async () => {
    if (!draft || saving) return;
    if (Object.keys(errors).length > 0) {
      setShowErrors(true);
      setSaveError('Bitte prüfe die markierten Felder.');
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      await saveMyShowcase(draftToShowcase(draft));
      savedRef.current = true;
      if (mountedRef.current) router.back();
    } catch (error) {
      if (mountedRef.current) setSaveError(getShowcaseSaveErrorMessage(error));
    } finally {
      if (mountedRef.current) setSaving(false);
    }
  }, [draft, errors, saving]);

  const setEntry = (listKey, index, changes) => update((current) => ({
    ...current,
    [listKey]: current[listKey].map((item, i) => (i === index ? { ...item, ...changes } : item)),
  }));
  const removeEntry = (listKey, index) => update((current) => ({
    ...current,
    [listKey]: current[listKey].filter((_, i) => i !== index),
  }));
  const move = (listKey) => (index, delta) => update((current) => ({ ...current, [listKey]: moveItem(current[listKey], index, delta) }));

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={s(8)} accessibilityRole="button" accessibilityLabel="Zurück" style={styles.headerButton}>
          <Ionicons name="chevron-back" size={s(26)} color={PROFILE_THEME.goldText} />
        </Pressable>
        <Text style={styles.headerTitle}>Ziel, Erfolge & Top 5</Text>
        <Pressable
          onPress={save}
          disabled={!draft || saving || !dirty}
          accessibilityRole="button"
          accessibilityState={{ disabled: !draft || saving || !dirty, busy: saving }}
          style={[styles.headerButton, styles.saveButton, (!dirty || saving) && styles.disabled]}
        >
          {saving ? <ActivityIndicator color={PROFILE_THEME.goldText} /> : <Text style={styles.saveText}>Speichern</Text>}
        </Pressable>
      </View>

      {!draft ? (
        <View style={styles.center}>
          {loadError ? (
            <>
              <Text style={styles.loadError}>{loadError}</Text>
              <Pressable onPress={load} accessibilityRole="button" style={styles.retry}>
                <Text style={styles.addText}>Erneut versuchen</Text>
              </Pressable>
            </>
          ) : <ActivityIndicator color={PROFILE_THEME.goldText} />}
        </View>
      ) : (
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView
            style={styles.flex}
            contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + sv(40) }]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <Text style={styles.intro}>
              Alles ist freiwillig. Was du leer lässt, erscheint nicht auf deinem Profil. Wer die Karten sehen darf, stellst du in den Einstellungen unter Privatsphäre ein.
            </Text>
            {saveError ? <Text style={styles.saveError}>{saveError}</Text> : null}

            <Section
              icon="bullseye-arrow"
              title="Mein Ziel"
              hint="Dein großes Ziel, z. B. „100-km-Ultra“."
              action={draft.goal ? (
                <Pressable onPress={() => update((current) => ({ ...current, goal: null }))} accessibilityRole="button" style={styles.removeLink}>
                  <Text style={styles.removeText}>Ziel entfernen</Text>
                </Pressable>
              ) : (
                <AddButton label="Ziel hinzufügen" onPress={() => update((current) => ({ ...current, goal: emptyEntry() }))} />
              )}
            >
              {draft.goal ? (
                <View style={styles.item}>
                  <Field
                    label="Ziel"
                    value={draft.goal.title}
                    onChangeText={(title) => update((current) => ({ ...current, goal: { ...current.goal, title } }))}
                    placeholder="z. B. 100-km-Ultra"
                    maxLength={SHOWCASE_LIMITS.title}
                    error={visibleErrors['goal.title']}
                  />
                  <Field
                    label="Kommentar (optional)"
                    value={draft.goal.comment}
                    onChangeText={(comment) => update((current) => ({ ...current, goal: { ...current.goal, comment } }))}
                    placeholder="Warum ist dir das wichtig?"
                    maxLength={SHOWCASE_LIMITS.comment}
                    multiline
                    error={visibleErrors['goal.comment']}
                  />
                </View>
              ) : null}
            </Section>

            <Section
              icon="trophy-outline"
              title="Meine Erfolge"
              hint={`Deine größten Erfolge, bis zu ${SHOWCASE_LIMITS.achievements}. Der erste steht auf der Karte.`}
              action={(
                <AddButton
                  label="Erfolg hinzufügen"
                  disabled={draft.achievements.length >= SHOWCASE_LIMITS.achievements}
                  onPress={() => update((current) => ({ ...current, achievements: [...current.achievements, emptyEntry()] }))}
                />
              )}
            >
              {draft.achievements.map((item, index) => (
                <View key={item.key} style={styles.item}>
                  <View style={styles.itemHead}>
                    <Text style={styles.itemTitle}>Erfolg {index + 1}</Text>
                    <ItemControls
                      index={index}
                      count={draft.achievements.length}
                      onMove={move('achievements')}
                      onRemove={() => removeEntry('achievements', index)}
                      removeLabel={`Erfolg ${index + 1} entfernen`}
                    />
                  </View>
                  <Field
                    label="Erfolg"
                    value={item.title}
                    onChangeText={(title) => setEntry('achievements', index, { title })}
                    placeholder="z. B. Marathon"
                    maxLength={SHOWCASE_LIMITS.title}
                    error={visibleErrors[`achievements.${index}.title`]}
                  />
                  <Field
                    label="Kommentar (optional)"
                    value={item.comment}
                    onChangeText={(comment) => setEntry('achievements', index, { comment })}
                    placeholder="Ein paar Worte dazu"
                    maxLength={SHOWCASE_LIMITS.comment}
                    multiline
                    error={visibleErrors[`achievements.${index}.comment`]}
                  />
                </View>
              ))}
            </Section>

            <Section
              icon="book-open-variant"
              title="Meine Top 5"
              hint="Empfehlungen wie ein Buch, ein YouTube-Video oder ein Podcast."
              action={(
                <AddButton
                  label="Empfehlung hinzufügen"
                  disabled={draft.recommendations.length >= SHOWCASE_LIMITS.recommendations}
                  onPress={() => update((current) => ({ ...current, recommendations: [...current.recommendations, emptyRecommendation()] }))}
                />
              )}
            >
              {draft.recommendations.map((item, index) => (
                <View key={item.key} style={styles.item}>
                  <View style={styles.itemHead}>
                    <Text style={styles.itemTitle}>Empfehlung {index + 1}</Text>
                    <ItemControls
                      index={index}
                      count={draft.recommendations.length}
                      onMove={move('recommendations')}
                      onRemove={() => removeEntry('recommendations', index)}
                      removeLabel={`Empfehlung ${index + 1} entfernen`}
                    />
                  </View>
                  <View style={styles.types} accessibilityRole="radiogroup" accessibilityLabel="Art der Empfehlung">
                    {RECOMMENDATION_TYPES.map((type) => {
                      const active = item.type === type.key;
                      return (
                        <Pressable
                          key={type.key}
                          onPress={() => setEntry('recommendations', index, { type: type.key })}
                          accessibilityRole="radio"
                          accessibilityState={{ selected: active }}
                          style={[styles.type, active && styles.typeActive]}
                        >
                          <Ionicons name={type.icon} size={s(14)} color={active ? PROFILE_THEME.goldBright : PROFILE_THEME.textDim} />
                          <Text style={[styles.typeText, active && styles.typeTextActive]}>{type.label}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  <Field
                    label="Titel"
                    value={item.title}
                    onChangeText={(title) => setEntry('recommendations', index, { title })}
                    placeholder="z. B. Atomic Habits"
                    maxLength={SHOWCASE_LIMITS.recommendationTitle}
                    error={visibleErrors[`recommendations.${index}.title`]}
                  />
                  <Field
                    label="Kommentar (optional)"
                    value={item.comment}
                    onChangeText={(comment) => setEntry('recommendations', index, { comment })}
                    placeholder="Warum empfiehlst du es?"
                    maxLength={SHOWCASE_LIMITS.comment}
                    multiline
                    error={visibleErrors[`recommendations.${index}.comment`]}
                  />
                  <Field
                    label="Link (optional)"
                    value={item.link}
                    onChangeText={(link) => setEntry('recommendations', index, { link })}
                    onBlur={() => { if (item.link) setEntry('recommendations', index, { link: normalizeLinkInput(item.link) }); }}
                    placeholder="https://…"
                    maxLength={SHOWCASE_LIMITS.link}
                    keyboardType="url"
                    autoCapitalize="none"
                    error={visibleErrors[`recommendations.${index}.link`]}
                  />
                </View>
              ))}
            </Section>
          </ScrollView>
        </KeyboardAvoidingView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: PROFILE_THEME.background },
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: s(10), minHeight: sv(52) },
  headerButton: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, color: PROFILE_THEME.name, fontSize: sf(18), fontWeight: '900', textAlign: 'center' },
  saveButton: { paddingHorizontal: s(12) },
  saveText: { color: PROFILE_THEME.goldText, fontSize: sf(15), fontWeight: '900' },
  disabled: { opacity: 0.4 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: s(24) },
  loadError: { color: COLORS.textSecondary, fontSize: sf(14), textAlign: 'center' },
  retry: { marginTop: sv(12), padding: s(10) },
  content: { paddingHorizontal: s(18), paddingTop: sv(6) },
  intro: { color: PROFILE_THEME.textDim, fontSize: sf(13), lineHeight: sf(19) },
  saveError: { color: COLORS.errorLight, fontSize: sf(13), marginTop: sv(12) },
  section: {
    marginTop: sv(22),
    padding: s(16),
    borderRadius: s(18),
    borderWidth: 1,
    borderColor: 'rgba(231,201,138,0.28)',
    backgroundColor: '#0E0812',
  },
  sectionHead: { flexDirection: 'row', alignItems: 'center' },
  sectionText: { flex: 1, marginLeft: s(12) },
  sectionTitle: { color: PROFILE_THEME.name, fontSize: sf(18), fontWeight: '900' },
  sectionHint: { color: PROFILE_THEME.textDim, fontSize: sf(12), lineHeight: sf(17), marginTop: sv(2) },
  item: {
    marginTop: sv(14),
    paddingTop: sv(12),
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: PROFILE_THEME.divider,
  },
  itemHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  itemTitle: { color: PROFILE_THEME.goldText, fontSize: sf(13), fontWeight: '800' },
  controls: { flexDirection: 'row', alignItems: 'center', gap: s(14) },
  field: { marginTop: sv(10) },
  fieldHead: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: sv(6) },
  fieldLabel: { color: PROFILE_THEME.textSoft, fontSize: sf(12), fontWeight: '700' },
  count: { color: COLORS.textFaint, fontSize: sf(11) },
  input: {
    minHeight: sv(46),
    borderRadius: s(14),
    borderWidth: 1,
    borderColor: COLORS.borderMid,
    backgroundColor: COLORS.backgroundDeep,
    paddingHorizontal: s(14),
    color: COLORS.textPrimary,
    fontSize: sf(15),
  },
  inputMultiline: { minHeight: sv(80), paddingTop: sv(12), textAlignVertical: 'top' },
  inputError: { borderColor: COLORS.error },
  error: { color: COLORS.errorLight, fontSize: sf(11.5), marginTop: sv(5) },
  types: { flexDirection: 'row', flexWrap: 'wrap', gap: s(8), marginTop: sv(10) },
  type: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(5),
    paddingHorizontal: s(10),
    paddingVertical: sv(6),
    borderRadius: s(14),
    borderWidth: 1,
    borderColor: COLORS.borderMid,
  },
  typeActive: { borderColor: PROFILE_THEME.goldMid, backgroundColor: '#1A0F1F' },
  typeText: { color: PROFILE_THEME.textDim, fontSize: sf(12), fontWeight: '700' },
  typeTextActive: { color: PROFILE_THEME.goldBright },
  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: sv(14),
    minHeight: sv(42),
    borderRadius: s(14),
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(231,201,138,0.45)',
  },
  addText: { color: PROFILE_THEME.goldText, fontSize: sf(14), fontWeight: '800', marginLeft: s(6) },
  removeLink: { marginTop: sv(12), alignSelf: 'flex-start', paddingVertical: sv(4) },
  removeText: { color: COLORS.errorLight, fontSize: sf(13), fontWeight: '700' },
  pressed: { opacity: 0.75 },
});
