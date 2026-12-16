import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import { loadLocation, canLocate } from '../utils/nativeCapabilities';
import {
  MAX_COUNTDOWN_TITLE,
  MAX_HASHTAG_LENGTH,
  MAX_LINK_LABEL,
  MAX_LINK_URL,
  MAX_LOCATION_NAME,
  MAX_POLL_OPTION,
  MAX_POLL_QUESTION,
  MAX_QUIZ_OPTIONS,
  MAX_SLIDER_QUESTION,
  MAX_STORY_CAPTION,
  MIN_QUIZ_OPTIONS,
  SLIDER_EMOJIS,
  checkLink,
  cleanHashtag,
  countdownProblem,
} from '../utils/storyState';
import { Frame } from './StoryStickerComposers';

const LETTERS = ['A', 'B', 'C', 'D'];

/** S22b: #hashtag. `value` = { tag }. */
export function HashtagComposer({ value, onChange, onCancel, onDone }) {
  const valid = Boolean(cleanHashtag(value.tag));
  return (
    <Frame title="Hashtag" onCancel={onCancel} onDone={onDone} doneDisabled={!valid}>
      <View style={styles.bigInputRow}>
        <Text style={styles.hash}>#</Text>
        <TextInput
          value={value.tag}
          onChangeText={(tag) => onChange({ ...value, tag: tag.replace(/^#+/, '') })}
          placeholder="hashtag"
          placeholderTextColor="rgba(255,255,255,0.4)"
          maxLength={MAX_HASHTAG_LENGTH}
          autoCapitalize="none"
          autoCorrect={false}
          autoFocus
          style={styles.bigInput}
          accessibilityLabel="Hashtag"
        />
      </View>
      <Text style={styles.hint}>Buchstaben, Zahlen und _. Leerzeichen werden zu _.</Text>
    </Frame>
  );
}

/** S22b: countdown. `value` = { title, endsAt: Date }. Android picks date and time one after another. */
export function CountdownComposer({ value, onChange, onCancel, onDone }) {
  const [picker, setPicker] = useState(null);
  const problem = countdownProblem(value.endsAt);
  const date = value.endsAt;
  const pick = (mode) => (_event, picked) => {
    if (Platform.OS !== 'ios') setPicker(null);
    if (!picked) return;
    const next = new Date(date);
    if (mode === 'date') next.setFullYear(picked.getFullYear(), picked.getMonth(), picked.getDate());
    else next.setHours(picked.getHours(), picked.getMinutes(), 0, 0);
    onChange({ ...value, endsAt: next });
  };
  return (
    <Frame title="Countdown" onCancel={onCancel} onDone={onDone} doneDisabled={!value.title.trim() || Boolean(problem)}>
      <View style={styles.card}>
        <TextInput
          value={value.title}
          onChangeText={(title) => onChange({ ...value, title })}
          placeholder="Name des Countdowns"
          placeholderTextColor="#8A8A8A"
          maxLength={MAX_COUNTDOWN_TITLE}
          style={styles.cardTitleInput}
          autoFocus
        />
        <View style={styles.whenRow}>
          <Pressable onPress={() => setPicker(picker === 'date' ? null : 'date')} style={[styles.whenButton, picker === 'date' && styles.whenActive]} accessibilityRole="button">
            <Ionicons name="calendar-outline" size={s(16)} color="#111111" />
            <Text style={styles.whenText}>{date.toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' })}</Text>
          </Pressable>
          <Pressable onPress={() => setPicker(picker === 'time' ? null : 'time')} style={[styles.whenButton, picker === 'time' && styles.whenActive]} accessibilityRole="button">
            <Ionicons name="time-outline" size={s(16)} color="#111111" />
            <Text style={styles.whenText}>{date.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}</Text>
          </Pressable>
        </View>
      </View>
      {picker ? (
        <DateTimePicker
          value={date}
          mode={picker}
          display={Platform.OS === 'ios' ? 'spinner' : 'default'}
          minimumDate={picker === 'date' ? new Date() : undefined}
          maximumDate={picker === 'date' ? new Date(Date.now() + 364 * 86_400_000) : undefined}
          onChange={pick(picker)}
          themeVariant="dark"
          accentColor={COLORS.gold}
          textColor={COLORS.white}
          locale="de-DE"
          is24Hour
        />
      ) : null}
      <Text style={[styles.hint, problem && value.title.trim() ? styles.error : null]}>{problem ?? 'Bis zu einem Jahr im Voraus.'}</Text>
    </Frame>
  );
}

/** S22b: link. `value` = { url, label }. The check mirrors the API; the server decides. */
export function LinkComposer({ value, onChange, onCancel, onDone }) {
  const check = checkLink(value.url);
  const typed = value.url.trim().length > 0;
  return (
    <Frame title="Link" onCancel={onCancel} onDone={onDone} doneDisabled={Boolean(check.problem)}>
      <View style={styles.field}>
        <Ionicons name="link" size={s(18)} color={COLORS.softGold} />
        <TextInput
          value={value.url}
          onChangeText={(url) => onChange({ ...value, url })}
          placeholder="https://"
          placeholderTextColor="rgba(255,255,255,0.4)"
          maxLength={MAX_LINK_URL}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          autoFocus
          style={styles.fieldInput}
          accessibilityLabel="Link-Adresse"
        />
      </View>
      <View style={styles.field}>
        <Ionicons name="pricetag-outline" size={s(18)} color={COLORS.softGold} />
        <TextInput
          value={value.label}
          onChangeText={(label) => onChange({ ...value, label })}
          placeholder="Sticker-Text (optional)"
          placeholderTextColor="rgba(255,255,255,0.4)"
          maxLength={MAX_LINK_LABEL}
          style={styles.fieldInput}
          accessibilityLabel="Sticker-Text"
        />
      </View>
      {typed ? (
        check.problem
          ? <Text style={[styles.hint, styles.error]}>{check.problem}</Text>
          : <Text style={styles.hint}>Wer tippt, sieht vor dem Öffnen die Adresse: {check.host.replace(/^www\./, '')}</Text>
      ) : (
        <Text style={styles.hint}>Nur sichere Links (https), keine Kurzlinks. Links werden wie Texte geprüft und können gemeldet werden.</Text>
      )}
    </Frame>
  );
}

/**
 * S22b: place. Suggestions from the current position when the build has expo-location (only the
 * place names are kept, never the position); typing always works.
 */
export function LocationComposer({ onCancel, onPick }) {
  const [query, setQuery] = useState('');
  const [nearby, setNearby] = useState([]);
  const [results, setResults] = useState([]);
  const [state, setState] = useState(canLocate() ? 'idle' : 'unavailable');
  const requestRef = useRef(0);

  const locate = async () => {
    const Location = loadLocation();
    if (!Location) return;
    setState('loading');
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) { setState('denied'); return; }
      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy?.Balanced ?? 3 });
      const places = await Location.reverseGeocodeAsync({ latitude: position.coords.latitude, longitude: position.coords.longitude });
      setNearby(placeSuggestions(places));
      setState('ready');
    } catch {
      setState('failed');
    }
  };

  useEffect(() => {
    const requestId = ++requestRef.current;
    const term = query.trim();
    const Location = loadLocation();
    if (term.length < 3 || !Location?.geocodeAsync) { setResults([]); return undefined; }
    const timer = setTimeout(async () => {
      try {
        const found = await Location.geocodeAsync(term);
        const places = await Promise.all(found.slice(0, 3).map((point) => Location.reverseGeocodeAsync({ latitude: point.latitude, longitude: point.longitude }).catch(() => [])));
        if (requestId === requestRef.current) setResults(placeSuggestions(places.flat(), term));
      } catch {
        if (requestId === requestRef.current) setResults([]);
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [query]);

  const typed = query.trim();
  const list = dedupePlaces([...(typed ? [{ name: typed, locality: nearby[0]?.locality ?? '' }] : []), ...results, ...(typed ? [] : nearby)]);

  return (
    <Frame title="Standort" onCancel={onCancel}>
      <View style={styles.field}>
        <Ionicons name="search" size={s(18)} color={COLORS.softGold} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Ort suchen oder eingeben"
          placeholderTextColor="rgba(255,255,255,0.4)"
          maxLength={MAX_LOCATION_NAME}
          autoFocus
          style={styles.fieldInput}
          accessibilityLabel="Ort"
        />
      </View>
      {state === 'idle' ? (
        <Pressable onPress={locate} style={({ pressed }) => [styles.nearby, pressed && styles.pressed]} accessibilityRole="button">
          <Ionicons name="navigate" size={s(16)} color={COLORS.gold} />
          <Text style={styles.nearbyText}>Orte in meiner Nähe vorschlagen</Text>
        </Pressable>
      ) : state === 'loading' ? <ActivityIndicator style={styles.spinner} color={COLORS.softGold} /> : null}
      {state === 'denied' ? <Text style={styles.hint}>Ohne Standortfreigabe kannst du den Ort einfach eintippen.</Text> : null}
      {state === 'failed' ? <Text style={styles.hint}>Orte in der Nähe konnten nicht geladen werden. Tipp den Ort einfach ein.</Text> : null}
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.results}>
        {list.map((place) => (
          <Pressable
            key={`${place.name}|${place.locality}`}
            onPress={() => onPick(place)}
            style={({ pressed }) => [styles.place, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={`${place.name}${place.locality ? `, ${place.locality}` : ''}`}
          >
            <Ionicons name="location-sharp" size={s(18)} color={COLORS.gold} />
            <View style={styles.placeText}>
              <Text style={styles.placeName} numberOfLines={1}>{place.name}</Text>
              {place.locality ? <Text style={styles.placeLocality} numberOfLines={1}>{place.locality}</Text> : null}
            </View>
          </Pressable>
        ))}
      </ScrollView>
      <Text style={styles.hint}>Gespeichert wird nur der Ortsname, nie deine Position.</Text>
    </Frame>
  );
}

/** Reverse-geocoded addresses → { name, locality } suggestions (street level up to the town). */
export function placeSuggestions(places, preferred = '') {
  const out = [];
  for (const place of Array.isArray(places) ? places : []) {
    if (!place) continue;
    const locality = clip(place.city || place.subregion || place.region || '');
    const candidates = [place.name, place.district, place.city, place.region].map(clip).filter(Boolean);
    for (const name of candidates) {
      // House numbers are too exact for a story; skip names that look like an address.
      if (/\d/.test(name) && !preferred) continue;
      out.push({ name, locality: name === locality ? clip(place.region || place.country || '') : locality });
    }
  }
  return dedupePlaces(out).slice(0, 8);
}

function clip(value) {
  return `${value ?? ''}`.trim().slice(0, MAX_LOCATION_NAME);
}

function dedupePlaces(list) {
  const seen = new Set();
  return list.filter((place) => {
    const key = `${place.name}|${place.locality}`.toLowerCase();
    if (!place.name || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** S22b: quiz. `value` = { question, options, correct }; tap the letter to mark the right answer. */
export function QuizComposer({ value, onChange, onCancel, onDone }) {
  const filled = value.options.filter((option) => option.trim()).length;
  const correctFilled = Boolean(value.options[value.correct]?.trim());
  const setOption = (index, text) => onChange({ ...value, options: value.options.map((option, i) => (i === index ? text : option)) });
  const removeOption = (index) => onChange({
    ...value,
    options: value.options.filter((_item, i) => i !== index),
    correct: value.correct === index ? 0 : value.correct > index ? value.correct - 1 : value.correct,
  });
  return (
    <Frame title="Quiz" onCancel={onCancel} onDone={onDone} doneDisabled={filled < MIN_QUIZ_OPTIONS || !correctFilled}>
      <View style={[styles.card, styles.quizCard]}>
        <View style={styles.quizHead}>
          <TextInput
            value={value.question}
            onChangeText={(question) => onChange({ ...value, question })}
            placeholder="Stell eine Quizfrage …"
            placeholderTextColor="rgba(255,255,255,0.5)"
            maxLength={MAX_POLL_QUESTION}
            style={styles.quizQuestion}
            multiline
            autoFocus
          />
        </View>
        <View style={styles.quizBody}>
          {value.options.map((option, index) => {
            const right = value.correct === index;
            return (
              <View key={index} style={[styles.quizRow, right && styles.quizRowRight]}>
                <Pressable
                  onPress={() => onChange({ ...value, correct: index })}
                  style={[styles.quizLetter, right && styles.quizLetterRight]}
                  hitSlop={s(6)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: right }}
                  accessibilityLabel={`Antwort ${LETTERS[index]} als richtig markieren`}
                >
                  {right ? <Ionicons name="checkmark" size={s(15)} color={COLORS.white} /> : <Text style={styles.quizLetterText}>{LETTERS[index]}</Text>}
                </Pressable>
                <TextInput
                  value={option}
                  onChangeText={(text) => setOption(index, text)}
                  placeholder={`Antwort ${LETTERS[index]}`}
                  placeholderTextColor="#8A8A8A"
                  maxLength={MAX_POLL_OPTION}
                  style={styles.quizInput}
                />
                {value.options.length > MIN_QUIZ_OPTIONS ? (
                  <Pressable onPress={() => removeOption(index)} hitSlop={s(8)} accessibilityRole="button" accessibilityLabel={`Antwort ${LETTERS[index]} entfernen`}>
                    <Ionicons name="close-circle" size={s(20)} color="#9A9A9A" />
                  </Pressable>
                ) : null}
              </View>
            );
          })}
          {value.options.length < MAX_QUIZ_OPTIONS ? (
            <Pressable onPress={() => onChange({ ...value, options: [...value.options, ''] })} style={styles.addOption} accessibilityRole="button">
              <Ionicons name="add" size={s(18)} color={COLORS.background} />
              <Text style={styles.addOptionText}>Antwort hinzufügen</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
      <Text style={styles.hint}>Tippe auf den Buchstaben der richtigen Antwort. Wer mitmacht, sieht sie erst nach der eigenen Antwort.</Text>
    </Frame>
  );
}

/** S22b: emoji slider. `value` = { question, emoji }. */
export function SliderComposer({ value, onChange, onCancel, onDone }) {
  return (
    <Frame title="Emoji-Regler" onCancel={onCancel} onDone={onDone}>
      <View style={styles.card}>
        <TextInput
          value={value.question}
          onChangeText={(question) => onChange({ ...value, question })}
          placeholder="Stell eine Frage …"
          placeholderTextColor="#8A8A8A"
          maxLength={MAX_SLIDER_QUESTION}
          style={styles.cardTitleInput}
          autoFocus
        />
        <View style={styles.sliderPreview}>
          <View style={styles.sliderTrack}><View style={styles.sliderFill} /></View>
          <Text style={styles.sliderEmoji}>{value.emoji}</Text>
        </View>
      </View>
      <View style={styles.emojiRow}>
        {SLIDER_EMOJIS.map((emoji) => (
          <Pressable
            key={emoji}
            onPress={() => onChange({ ...value, emoji })}
            style={[styles.emojiChoice, value.emoji === emoji && styles.emojiChoiceActive]}
            accessibilityRole="radio"
            accessibilityState={{ selected: value.emoji === emoji }}
            accessibilityLabel={`Emoji ${emoji}`}
          >
            <Text style={styles.emojiChoiceText}>{emoji}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.hint}>Nur du siehst, wer wie weit geschoben hat. Andere sehen den Durchschnitt nach ihrer Antwort.</Text>
    </Frame>
  );
}

/** S22b: caption at the bottom of the story. `value` = { text }. Empty + Fertig removes it. */
export function CaptionComposer({ value, onChange, onCancel, onDone }) {
  return (
    <Frame title="Bildunterschrift" onCancel={onCancel} onDone={onDone}>
      <View style={styles.captionBox}>
        <TextInput
          value={value.text}
          onChangeText={(text) => onChange({ ...value, text })}
          placeholder="Bildunterschrift hinzufügen …"
          placeholderTextColor="rgba(255,255,255,0.45)"
          maxLength={MAX_STORY_CAPTION}
          multiline
          autoFocus
          style={styles.captionInput}
          accessibilityLabel="Bildunterschrift"
        />
        <Text style={styles.counter}>{MAX_STORY_CAPTION - value.text.length}</Text>
      </View>
      <Text style={styles.hint}>Steht unten auf deiner Story und wird wie alle Texte geprüft.</Text>
    </Frame>
  );
}

const styles = StyleSheet.create({
  hint: { color: COLORS.textDim, fontSize: sf(12), textAlign: 'center', marginTop: sv(12), paddingHorizontal: s(28), lineHeight: sf(17) },
  error: { color: COLORS.errorLight ?? '#FF8A80' },
  pressed: { opacity: 0.7 },
  bigInputRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: s(24), marginTop: sv(40) },
  hash: { color: COLORS.gold, fontSize: sf(36), fontWeight: '900', marginRight: s(4) },
  bigInput: { color: COLORS.white, fontSize: sf(32), fontWeight: '900', minWidth: s(120), paddingVertical: sv(6) },
  card: { marginHorizontal: s(28), backgroundColor: COLORS.white, borderRadius: s(16), padding: s(14) },
  cardTitleInput: { color: '#111111', fontSize: sf(17), fontWeight: '900', textAlign: 'center', marginBottom: sv(10), paddingVertical: sv(4) },
  whenRow: { flexDirection: 'row', gap: s(8) },
  whenButton: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: s(6), backgroundColor: '#F1F1F1', borderRadius: s(10), paddingVertical: sv(10) },
  whenActive: { backgroundColor: 'rgba(231,201,138,0.45)' },
  whenText: { color: '#111111', fontSize: sf(14), fontWeight: '800' },
  field: {
    flexDirection: 'row', alignItems: 'center', gap: s(8), marginHorizontal: s(16), marginBottom: sv(10), borderRadius: s(12),
    backgroundColor: 'rgba(255,255,255,0.1)', paddingHorizontal: s(12),
  },
  fieldInput: { flex: 1, color: COLORS.white, fontSize: sf(16), paddingVertical: sv(11) },
  nearby: { flexDirection: 'row', alignItems: 'center', gap: s(8), marginHorizontal: s(16), paddingVertical: sv(10) },
  nearbyText: { color: COLORS.gold, fontSize: sf(14), fontWeight: '800' },
  spinner: { marginVertical: sv(10) },
  results: { paddingHorizontal: s(16) },
  place: { flexDirection: 'row', alignItems: 'center', gap: s(10), paddingVertical: sv(10) },
  placeText: { flex: 1 },
  placeName: { color: COLORS.white, fontSize: sf(15), fontWeight: '800' },
  placeLocality: { color: COLORS.textDim, fontSize: sf(12), marginTop: sv(1) },
  quizCard: { padding: 0, overflow: 'hidden' },
  quizHead: { backgroundColor: '#1B1B1D', padding: s(14) },
  quizQuestion: { color: COLORS.white, fontSize: sf(17), fontWeight: '900', textAlign: 'center' },
  quizBody: { padding: s(12) },
  quizRow: { flexDirection: 'row', alignItems: 'center', gap: s(8), borderRadius: s(22), borderWidth: 1, borderColor: '#DADADA', paddingHorizontal: s(8), marginTop: sv(8) },
  quizRowRight: { borderColor: COLORS.closeFriends },
  quizLetter: { width: s(26), height: s(26), borderRadius: s(13), borderWidth: 1, borderColor: '#DADADA', alignItems: 'center', justifyContent: 'center' },
  quizLetterRight: { backgroundColor: COLORS.closeFriends, borderColor: COLORS.closeFriends },
  quizLetterText: { color: '#6B6B6B', fontSize: sf(12), fontWeight: '800' },
  quizInput: { flex: 1, color: '#111111', fontSize: sf(15), fontWeight: '700', paddingVertical: sv(9) },
  addOption: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: s(4), marginTop: sv(10), paddingVertical: sv(8), borderRadius: s(10), backgroundColor: COLORS.gold },
  addOptionText: { color: COLORS.background, fontSize: sf(13), fontWeight: '800' },
  sliderPreview: { height: s(44), justifyContent: 'center', marginHorizontal: s(10) },
  sliderTrack: { height: s(8), borderRadius: s(4), backgroundColor: '#E6E6E6', overflow: 'hidden' },
  sliderFill: { width: '35%', height: '100%', backgroundColor: COLORS.gold },
  sliderEmoji: { position: 'absolute', left: '30%', fontSize: sf(32) },
  emojiRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: s(8), marginTop: sv(18), paddingHorizontal: s(16) },
  emojiChoice: { width: s(48), height: s(48), borderRadius: s(24), alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.1)' },
  emojiChoiceActive: { backgroundColor: 'rgba(231,201,138,0.35)', borderWidth: 2, borderColor: COLORS.gold },
  emojiChoiceText: { fontSize: sf(26) },
  captionBox: { marginHorizontal: s(16), borderRadius: s(14), backgroundColor: 'rgba(255,255,255,0.1)', padding: s(12) },
  captionInput: { color: COLORS.white, fontSize: sf(16), minHeight: sv(90), textAlignVertical: 'top' },
  counter: { alignSelf: 'flex-end', color: COLORS.textFaint, fontSize: sf(11) },
});
