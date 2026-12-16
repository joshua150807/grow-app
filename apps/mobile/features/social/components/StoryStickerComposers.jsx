import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import UserAvatar from '../../community/components/UserAvatar';
import { searchTaggablePeople } from '../services/postApi';
import {
  MAX_POLL_OPTION,
  MAX_POLL_OPTIONS,
  MAX_POLL_QUESTION,
  MAX_QUESTION_PROMPT,
  MIN_POLL_OPTIONS,
} from '../utils/storyState';

const SEARCH_DEBOUNCE_MS = 250;

export function Frame({ title, onCancel, onDone, doneDisabled = false, children }) {
  // The frame covers the whole screen (status bar included): keep its buttons below the
  // status bar / Dynamic Island, or "Fertig" ends up under the battery icon.
  const insets = useSafeAreaInsets();
  // Tapping an empty spot closes the frame like in the text editor: it places the sticker when
  // "Fertig" would work, otherwise it cancels.
  const closeFromBackdrop = () => {
    if (onDone && !doneDisabled) onDone();
    else onCancel();
  };
  return (
    <KeyboardAvoidingView
      style={[styles.frame, { paddingTop: insets.top + sv(12) }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <Pressable style={StyleSheet.absoluteFill} onPress={closeFromBackdrop} accessible={false} />
      <View style={styles.top}>
        <View style={styles.chipPlaceholder}>
          <Pressable onPress={onCancel} hitSlop={s(10)} style={styles.close} accessibilityRole="button" accessibilityLabel="Abbrechen">
            <Ionicons name="close" size={s(22)} color={COLORS.white} />
          </Pressable>
        </View>
        <Text style={styles.title}>{title}</Text>
        {onDone ? (
          <Pressable onPress={onDone} disabled={doneDisabled} style={[styles.chip, styles.chipDone, doneDisabled && styles.disabled]} accessibilityRole="button">
            <Text style={[styles.chipText, styles.chipDoneText]}>Fertig</Text>
          </Pressable>
        ) : <View style={styles.chipPlaceholder} />}
      </View>
      {children}
    </KeyboardAvoidingView>
  );
}

/** Poll: an optional question and 2-5 answers. `value` = { question, options }. */
export function PollComposer({ value, onChange, onCancel, onDone }) {
  const filled = value.options.filter((option) => option.trim()).length;
  const setOption = (index, text) => onChange({ ...value, options: value.options.map((option, i) => (i === index ? text : option)) });
  return (
    <Frame title="Umfrage" onCancel={onCancel} onDone={onDone} doneDisabled={filled < MIN_POLL_OPTIONS}>
      <View style={styles.card}>
        <TextInput
          value={value.question}
          onChangeText={(question) => onChange({ ...value, question })}
          placeholder="Stell eine Frage …"
          placeholderTextColor="#8A8A8A"
          maxLength={MAX_POLL_QUESTION}
          style={styles.cardTitleInput}
          autoFocus
        />
        {value.options.map((option, index) => (
          <View key={index} style={styles.optionRow}>
            <TextInput
              value={option}
              onChangeText={(text) => setOption(index, text)}
              placeholder={`Antwort ${index + 1}`}
              placeholderTextColor="#8A8A8A"
              maxLength={MAX_POLL_OPTION}
              style={styles.optionInput}
            />
            {value.options.length > MIN_POLL_OPTIONS ? (
              <Pressable
                onPress={() => onChange({ ...value, options: value.options.filter((_item, i) => i !== index) })}
                hitSlop={s(8)}
                accessibilityRole="button"
                accessibilityLabel={`Antwort ${index + 1} entfernen`}
              >
                <Ionicons name="close-circle" size={s(20)} color="#9A9A9A" />
              </Pressable>
            ) : null}
          </View>
        ))}
        {value.options.length < MAX_POLL_OPTIONS ? (
          <Pressable onPress={() => onChange({ ...value, options: [...value.options, ''] })} style={styles.addOption} accessibilityRole="button">
            <Ionicons name="add" size={s(18)} color={COLORS.background} />
            <Text style={styles.addOptionText}>Antwort hinzufügen</Text>
          </Pressable>
        ) : null}
      </View>
      <Text style={styles.hint}>Bis zu {MAX_POLL_OPTIONS} Antworten. Nur du siehst, wer was gewählt hat.</Text>
    </Frame>
  );
}

/** Question sticker: the prompt people answer. `value` = { prompt }. */
export function QuestionComposer({ value, onChange, onCancel, onDone }) {
  return (
    <Frame title="Frage" onCancel={onCancel} onDone={onDone} doneDisabled={!value.prompt.trim()}>
      <View style={[styles.card, styles.questionCard]}>
        <View style={styles.questionHead}>
          <TextInput
            value={value.prompt}
            onChangeText={(prompt) => onChange({ ...value, prompt })}
            placeholder="Stell mir eine Frage"
            placeholderTextColor="rgba(0,0,0,0.45)"
            maxLength={MAX_QUESTION_PROMPT}
            style={styles.questionInput}
            multiline
            autoFocus
          />
        </View>
        <View style={styles.questionFake}><Text style={styles.questionFakeText}>Antwort eingeben …</Text></View>
      </View>
      <Text style={styles.hint}>Nur du siehst die Antworten. Sie werden automatisch geprüft.</Text>
    </Frame>
  );
}

/** @ sticker: search people who may be mentioned (same rules as tags, S20). */
export function MentionPicker({ onCancel, onPick }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const requestRef = useRef(0);

  useEffect(() => {
    const requestId = ++requestRef.current;
    const term = query.trim().replace(/^@/, '');
    if (!/^[A-Za-z0-9_.]{1,30}$/.test(term)) { setResults([]); setLoading(false); return undefined; }
    setLoading(true);
    const timer = setTimeout(() => {
      searchTaggablePeople(term)
        .then((users) => { if (requestId === requestRef.current) setResults(users); })
        .catch(() => { if (requestId === requestRef.current) setResults([]); })
        .finally(() => { if (requestId === requestRef.current) setLoading(false); });
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query]);

  return (
    <Frame title="Erwähnen" onCancel={onCancel}>
      <View style={styles.search}>
        <Text style={styles.at}>@</Text>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Nutzername"
          placeholderTextColor="rgba(255,255,255,0.45)"
          style={styles.searchInput}
          autoCapitalize="none"
          autoCorrect={false}
          autoFocus
        />
        {loading ? <ActivityIndicator color={COLORS.softGold} /> : null}
      </View>
      <FlatList
        data={results}
        keyExtractor={(item) => item.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.results}
        renderItem={({ item }) => (
          <Pressable
            onPress={() => item.canTag && onPick(item)}
            disabled={!item.canTag}
            style={({ pressed }) => [styles.person, pressed && styles.pressed, !item.canTag && styles.disabled]}
            accessibilityRole="button"
            accessibilityState={{ disabled: !item.canTag }}
            accessibilityLabel={item.canTag ? `@${item.username} erwähnen` : `@${item.username} erlaubt keine Erwähnungen`}
          >
            <UserAvatar uri={item.avatarUrl} username={item.username} size={s(36)} />
            <View style={styles.personText}>
              <Text style={styles.personName}>@{item.username}</Text>
              {!item.canTag ? <Text style={styles.personHint}>Erlaubt keine Erwähnungen</Text> : null}
            </View>
          </Pressable>
        )}
        ListEmptyComponent={query.trim() && !loading ? <Text style={styles.hint}>Niemand gefunden.</Text> : null}
      />
    </Frame>
  );
}

const styles = StyleSheet.create({
  frame: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.82)' },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: s(16), marginBottom: sv(18) },
  title: { color: COLORS.white, fontSize: sf(16), fontWeight: '900' },
  chip: { minWidth: s(80), height: s(36), borderRadius: s(18), backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center', paddingHorizontal: s(12) },
  chipPlaceholder: { minWidth: s(80), alignItems: 'flex-start' },
  close: { width: s(36), height: s(36), borderRadius: s(18), backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center' },
  chipText: { color: COLORS.white, fontSize: sf(13), fontWeight: '800' },
  chipDone: { backgroundColor: COLORS.gold },
  chipDoneText: { color: COLORS.background },
  disabled: { opacity: 0.45 },
  card: { marginHorizontal: s(28), backgroundColor: COLORS.white, borderRadius: s(16), padding: s(14) },
  cardTitleInput: { color: '#111111', fontSize: sf(17), fontWeight: '900', textAlign: 'center', marginBottom: sv(10), paddingVertical: sv(4) },
  optionRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#F1F1F1', borderRadius: s(10), paddingHorizontal: s(10), marginTop: sv(8) },
  optionInput: { flex: 1, color: '#111111', fontSize: sf(15), fontWeight: '700', paddingVertical: sv(10), textAlign: 'center' },
  addOption: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: s(4), marginTop: sv(10), paddingVertical: sv(8), borderRadius: s(10), backgroundColor: COLORS.gold },
  addOptionText: { color: COLORS.background, fontSize: sf(13), fontWeight: '800' },
  hint: { color: COLORS.textDim, fontSize: sf(12), textAlign: 'center', marginTop: sv(12), paddingHorizontal: s(28) },
  questionCard: { padding: 0, overflow: 'hidden' },
  questionHead: { backgroundColor: COLORS.gold, padding: s(16) },
  questionInput: { color: COLORS.background, fontSize: sf(18), fontWeight: '900', textAlign: 'center' },
  questionFake: { margin: s(12), backgroundColor: '#F1F1F1', borderRadius: s(10), paddingVertical: sv(10) },
  questionFakeText: { color: '#8A8A8A', fontSize: sf(14), textAlign: 'center' },
  search: {
    flexDirection: 'row', alignItems: 'center', gap: s(6), marginHorizontal: s(16), borderRadius: s(12),
    backgroundColor: 'rgba(255,255,255,0.1)', paddingHorizontal: s(12),
  },
  at: { color: COLORS.softGold, fontSize: sf(18), fontWeight: '900' },
  searchInput: { flex: 1, color: COLORS.white, fontSize: sf(16), paddingVertical: sv(11) },
  results: { paddingHorizontal: s(16), paddingTop: sv(8) },
  person: { flexDirection: 'row', alignItems: 'center', gap: s(10), paddingVertical: sv(8) },
  personText: { flex: 1 },
  personName: { color: COLORS.white, fontSize: sf(15), fontWeight: '800' },
  personHint: { color: COLORS.textDim, fontSize: sf(12) },
  pressed: { opacity: 0.7 },
});
