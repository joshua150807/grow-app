import { useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, ScrollView, Keyboard, Platform } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';

import { COLORS } from '../../../../constants/colors';
import { s } from '../../../../constants/layout';
import PressableScale from '../../../../components/ui/PressableScale';
import { styles } from '../styles/leitfragenStyles';
import GoldButton from './GoldButton';
import HintsAccordion from './HintsAccordion';
import ImageSlot from './ImageSlot';

export default function QuestionStep({
  areaIndex,
  areaCount,
  question,
  questionIndex,
  header,
  value,
  onChangeText,
  dictation,
  saving = false,
  onContinue,
}) {
  const inputRef = useRef(null);
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, () => setKeyboardVisible(true));
    const hideSub = Keyboard.addListener(hideEvent, () => setKeyboardVisible(false));

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  // Sobald man selbst ins Feld tippt, markiert oder tippt, endet ein laufendes Diktat sofort.
  // Sonst setzt jedes neue Diktat-Ergebnis den Text neu: Markierung und Cursor springen dann
  // immer wieder zurück und eigene Änderungen werden überschrieben.
  const handleFocus = () => {
    if (dictation.listening) dictation.cancel();
  };

  const handleChangeText = (text) => {
    if (dictation.listening) dictation.cancel();
    onChangeText(text);
  };

  return (
    <>
      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        {header}

        <View style={styles.questionCounterRow}>
          <View style={styles.questionCounterLine} />
          <Text style={styles.questionCounterText}>
            {`${areaIndex + 1} von ${areaCount} · Leitfrage ${questionIndex + 1}`}
          </Text>
          <View style={styles.questionCounterLine} />
        </View>

        <View style={[styles.goldCard, styles.questionCard]}>
          <Text style={styles.questionTitle}>{question.title}</Text>
          {question.image ? (
            <ImageSlot source={question.image} style={styles.questionImage} />
          ) : null}
        </View>

        <View style={[styles.goldCard, styles.answerCard]}>
          <TextInput
            ref={inputRef}
            value={value}
            onChangeText={handleChangeText}
            onFocus={handleFocus}
            placeholder="Schreibe hier deine Gedanken …"
            placeholderTextColor={COLORS.textFaint}
            style={styles.answerInput}
            multiline
            scrollEnabled={false}
            selectionColor={COLORS.gold}
            accessibilityLabel={question.title}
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
                  dictation.toggle(value);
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

          {dictation.error ? (
            <Text style={styles.dictateError}>{dictation.error}</Text>
          ) : null}
        </View>

        <HintsAccordion key={question.key} hints={question.hints} />
      </ScrollView>

      {/* Bei offener Tastatur liegt die Tab-Bar darunter: Button direkt über die Tastatur setzen. */}
      <View style={[styles.footer, keyboardVisible && styles.footerKeyboard]}>
        <GoldButton label="Weiter" onPress={onContinue} disabled={saving} />
      </View>
    </>
  );
}
