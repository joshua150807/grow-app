import { useCallback, useMemo, useRef, useState } from 'react';
import { View, Text, TextInput, Platform } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';

import { COLORS } from '../../../../constants/colors';
import { s } from '../../../../constants/layout';
import PressableScale from '../../../../components/ui/PressableScale';
import { useSpeechDictation } from '../hooks/useSpeechDictation';
import {
  LETTER_DELIVERY_OPTIONS,
  formatLetterDate,
  getDeliveryDate,
  getEarliestCustomDate,
  getLatestCustomDate,
} from '../utils/letterDelivery';
import { styles } from '../styles/leitfragenStyles';

export const LETTER_PROMPTS = [
  'Was hoffst du, hast du bis dahin geschafft?',
  'Was soll dein zukünftiges Ich auf keinen Fall vergessen?',
  'Wovor hast du gerade Angst und was würdest du dir dazu gern sagen?',
  'Worauf bist du heute stolz?',
];

const MAX_LENGTH = 10000;

// Brief schreiben + Stichtag wählen. Versiegelt wird im Screen (mit Bestätigung).
export default function LetterComposer({ body, onChangeBody, optionKey, onChangeOption, customDate, onChangeCustomDate }) {
  const inputRef = useRef(null);
  const [showAndroidPicker, setShowAndroidPicker] = useState(false);
  const now = useMemo(() => new Date(), []);

  const latestBodyRef = useRef(body);
  latestBodyRef.current = body;
  const handleDictatedText = useCallback((text) => onChangeBody(text.slice(0, MAX_LENGTH)), [onChangeBody]);
  const dictation = useSpeechDictation({ onText: handleDictatedText });

  const deliveryDate = getDeliveryDate(optionKey, customDate, now);

  const handleChangeText = (text) => {
    if (dictation.listening) dictation.cancel();
    onChangeBody(text);
  };

  return (
    <>
      <View style={[styles.goldCard, styles.letterPromptCard]}>
        <Text style={styles.letterPromptTitle}>Gedankenanstöße</Text>
        {LETTER_PROMPTS.map(prompt => (
          <View key={prompt} style={styles.letterPromptRow}>
            <Ionicons name="sparkles-outline" size={s(14)} color={COLORS.warmGold} />
            <Text style={styles.letterPromptText}>{prompt}</Text>
          </View>
        ))}
      </View>

      <View style={[styles.goldCard, styles.answerCard]}>
        <TextInput
          ref={inputRef}
          value={body}
          onChangeText={handleChangeText}
          onFocus={() => { if (dictation.listening) dictation.cancel(); }}
          placeholder="Liebes zukünftiges Ich, …"
          placeholderTextColor={COLORS.textFaint}
          style={[styles.answerInput, styles.letterInput]}
          multiline
          scrollEnabled={false}
          maxLength={MAX_LENGTH}
          selectionColor={COLORS.gold}
          accessibilityLabel="Brief an dich"
        />

        {dictation.available ? (
          <View style={styles.inputModeRow}>
            <PressableScale
              onPress={() => {
                if (dictation.listening) dictation.cancel();
                inputRef.current?.focus();
              }}
              style={styles.keyboardButton}
              accessibilityRole="button"
              accessibilityLabel="Tastatur öffnen"
            >
              <MaterialCommunityIcons name="keyboard-outline" size={s(24)} color={COLORS.paleGold} />
            </PressableScale>
            <View style={styles.inputModeDivider} />
            <PressableScale
              onPress={() => {
                inputRef.current?.blur();
                dictation.toggle(latestBodyRef.current);
              }}
              haptic="selection"
              style={[styles.dictateButton, dictation.listening && styles.dictateButtonActive]}
              accessibilityRole="button"
              accessibilityLabel={dictation.listening ? 'Diktat beenden' : 'Einsprechen'}
            >
              <MaterialCommunityIcons
                name={dictation.listening ? 'stop-circle-outline' : 'microphone-outline'}
                size={s(22)}
                color={COLORS.warmGold}
              />
              <Text style={styles.dictateText}>
                {dictation.listening ? 'Zuhören … Stopp' : 'Einsprechen'}
              </Text>
            </PressableScale>
          </View>
        ) : null}

        {dictation.error ? <Text style={styles.dictateError}>{dictation.error}</Text> : null}
      </View>

      <View style={[styles.goldCard, styles.letterDeliveryCard]}>
        <Text style={styles.letterPromptTitle}>Wann soll der Brief ankommen?</Text>
        <View style={styles.letterOptionGrid}>
          {LETTER_DELIVERY_OPTIONS.map(option => {
            const selected = option.key === optionKey;
            return (
              <PressableScale
                key={option.key}
                onPress={() => {
                  onChangeOption(option.key);
                  if (option.key === 'custom' && Platform.OS === 'android') setShowAndroidPicker(true);
                }}
                haptic="selection"
                style={[styles.letterOption, selected && styles.letterOptionSelected]}
                accessibilityRole="button"
                accessibilityState={{ selected }}
              >
                <Text style={[styles.letterOptionText, selected && styles.letterOptionTextSelected]}>
                  {option.label}
                </Text>
              </PressableScale>
            );
          })}
        </View>

        {optionKey === 'custom' && Platform.OS === 'ios' ? (
          <DateTimePicker
            value={customDate}
            mode="date"
            display="spinner"
            minimumDate={getEarliestCustomDate(now)}
            maximumDate={getLatestCustomDate(now)}
            onChange={(_event, selected) => { if (selected) onChangeCustomDate(selected); }}
            themeVariant="dark"
            accentColor={COLORS.gold}
            locale="de-DE"
          />
        ) : null}

        {optionKey === 'custom' && Platform.OS === 'android' && showAndroidPicker ? (
          <DateTimePicker
            value={customDate}
            mode="date"
            minimumDate={getEarliestCustomDate(now)}
            maximumDate={getLatestCustomDate(now)}
            onChange={(event, selected) => {
              setShowAndroidPicker(false);
              if (event?.type === 'set' && selected) onChangeCustomDate(selected);
            }}
          />
        ) : null}

        <Text style={styles.letterDeliveryHint}>
          {deliveryDate
            ? `Ankunft: ${formatLetterDate(deliveryDate)} um 9:00 Uhr`
            : 'Wähle ein Datum zwischen morgen und in 5 Jahren.'}
        </Text>
      </View>
    </>
  );
}
