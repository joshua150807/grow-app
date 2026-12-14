import { useCallback, useEffect, useRef, useState } from 'react';
import {
  View, Text, ScrollView, ActivityIndicator, Alert, Keyboard, KeyboardAvoidingView, Platform,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../../constants/colors';
import { s } from '../../../../constants/layout';
import PressableScale from '../../../../components/ui/PressableScale';
import { useLeitfragenAnswers } from '../hooks/useLeitfragenAnswers';
import { useLeitfragenProgress } from '../hooks/useLeitfragenProgress';
import { useLeitfragenLetters } from '../hooks/useLeitfragenLetters';
import { createLetterClientId } from '../services/leitfragenLetters';
import { formatLetterDate, getDeliveryDate, getEarliestCustomDate } from '../utils/letterDelivery';
import { styles } from '../styles/leitfragenStyles';
import LeitfragenScreenFrame from '../components/LeitfragenScreenFrame';
import LetterComposer from '../components/LetterComposer';
import GoldButton from '../components/GoldButton';
import LetterInfoButton from '../components/LetterInfoButton';

// Entwurf überlebt das Verlassen des Screens innerhalb der App-Sitzung (nicht gespeichert).
let draftBody = '';

function leave() {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace('/tools/leitfragen');
  }
}

export default function LeitfragenLetterScreen() {
  const { answersByKey, loading: answersLoading } = useLeitfragenAnswers();
  const { allComplete } = useLeitfragenProgress(answersByKey);
  const { sealedLetter, arrivedLetters, loading, loadError, load, seal, open, remove } = useLeitfragenLetters();

  const [composing, setComposing] = useState(false);
  const [body, setBody] = useState(draftBody);
  const [optionKey, setOptionKey] = useState('1y');
  const [customDate, setCustomDate] = useState(() => getEarliestCustomDate());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const [readingLetter, setReadingLetter] = useState(null);
  const clientIdRef = useRef(null);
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

  useFocusEffect(useCallback(() => {
    void load({ silent: true });
  }, [load]));

  const changeBody = useCallback((text) => {
    draftBody = text;
    setBody(text);
  }, []);

  const handleSeal = () => {
    const deliverAt = getDeliveryDate(optionKey, customDate);
    if (!body.trim() || !deliverAt) return;
    Keyboard.dismiss();

    Alert.alert(
      'Brief versiegeln?',
      `Danach kannst du ihn bis zum ${formatLetterDate(deliverAt)} nicht mehr lesen oder ändern. Löschen geht jederzeit.`,
      [
        { text: 'Abbrechen', style: 'cancel' },
        {
          text: 'Versiegeln',
          onPress: async () => {
            setBusy(true);
            setMessage(null);
            // Gleiche Kennung bei erneutem Versuch: der Brief wird nur einmal gespeichert.
            clientIdRef.current ??= createLetterClientId();
            const result = await seal({ clientLetterId: clientIdRef.current, body: body.trim(), deliverAt });
            setBusy(false);
            if (result.error) {
              setMessage(result.error);
              return;
            }
            clientIdRef.current = null;
            changeBody('');
            setComposing(false);
            setMessage(result.notificationScheduled
              ? null
              : 'Mitteilungen sind aus. Dein Brief wartet am Stichtag trotzdem hier auf dich.');
          },
        },
      ],
    );
  };

  const handleDelete = (letter) => {
    Alert.alert(
      letter.sealed ? 'Versiegelten Brief löschen?' : 'Brief löschen?',
      letter.sealed
        ? 'Du hast ihn noch nicht gelesen. Gelöscht ist er für immer weg.'
        : 'Gelöscht ist er für immer weg.',
      [
        { text: 'Abbrechen', style: 'cancel' },
        {
          text: 'Löschen',
          style: 'destructive',
          onPress: async () => {
            const result = await remove(letter.id);
            if (result.error) {
              setMessage(result.error);
            } else if (readingLetter?.id === letter.id) {
              setReadingLetter(null);
            }
          },
        },
      ],
    );
  };

  const handleOpen = async (letter) => {
    setBusy(true);
    setMessage(null);
    const result = await open(letter.id);
    setBusy(false);
    if (result.error) {
      setMessage(result.error);
      return;
    }
    setReadingLetter(result.letter);
  };

  const handleBack = () => {
    if (readingLetter) {
      setReadingLetter(null);
      return;
    }
    if (composing && (sealedLetter || arrivedLetters.length > 0)) {
      setComposing(false);
      return;
    }
    leave();
  };

  const initialLoading = (loading && arrivedLetters.length === 0 && !sealedLetter) || answersLoading;
  const canWrite = allComplete && !sealedLetter;
  // Ohne bisherigen Brief direkt mit dem Schreiben anfangen.
  const showComposer = canWrite && (composing || (!loading && !loadError && arrivedLetters.length === 0));

  let content;
  let footer = null;

  if (readingLetter) {
    content = (
      <View style={[styles.goldCard, styles.letterReadCard]}>
        <Text style={styles.letterReadMeta}>
          {`Geschrieben am ${formatLetterDate(readingLetter.createdAt)}`}
        </Text>
        <View style={styles.divider} />
        <Text style={styles.letterReadBody} selectable>{readingLetter.body}</Text>
      </View>
    );
    footer = <GoldButton label="Zurück zu deinen Briefen" onPress={() => setReadingLetter(null)} showChevron={false} />;
  } else if (initialLoading) {
    content = <ActivityIndicator color={COLORS.gold} style={styles.letterLoading} />;
  } else if (loadError && !sealedLetter && arrivedLetters.length === 0) {
    content = (
      <View style={[styles.goldCard, styles.errorCard]}>
        <Text style={styles.errorText}>{loadError}</Text>
        <PressableScale onPress={() => load()}>
          <Text style={styles.retryText}>Erneut versuchen</Text>
        </PressableScale>
      </View>
    );
  } else if (showComposer) {
    content = (
      <LetterComposer
        body={body}
        onChangeBody={changeBody}
        optionKey={optionKey}
        onChangeOption={setOptionKey}
        customDate={customDate}
        onChangeCustomDate={setCustomDate}
      />
    );
    const ready = body.trim().length > 0 && getDeliveryDate(optionKey, customDate) !== null;
    footer = busy
      ? <ActivityIndicator color={COLORS.warmGold} />
      : <GoldButton label="Brief versiegeln" onPress={handleSeal} disabled={!ready} showChevron={false} />;
  } else {
    content = (
      <>
        {arrivedLetters.map(letter => (
          <View key={letter.id} style={[styles.goldCard, styles.letterCard]}>
            <View style={styles.letterCardHeader}>
              <Ionicons
                name={letter.openedAt ? 'mail-open-outline' : 'mail-unread-outline'}
                size={s(26)}
                color={COLORS.warmGold}
              />
              <View style={styles.flex}>
                <Text style={styles.letterCardTitle}>
                  {letter.openedAt ? 'Dein Brief' : 'Ein Brief von dir ist angekommen'}
                </Text>
                <Text style={styles.letterCardMeta}>{`Angekommen am ${formatLetterDate(letter.deliverAt)}`}</Text>
              </View>
            </View>
            <View style={styles.letterCardActions}>
              <PressableScale onPress={() => handleOpen(letter)} disabled={busy} style={styles.letterCardButton}>
                <Text style={styles.letterCardButtonText}>{letter.openedAt ? 'Erneut lesen' : 'Brief öffnen'}</Text>
              </PressableScale>
              <PressableScale onPress={() => handleDelete(letter)} hitSlop={s(8)}>
                <Text style={styles.letterDeleteText}>Löschen</Text>
              </PressableScale>
            </View>
          </View>
        ))}

        {sealedLetter ? (
          <View style={[styles.goldCard, styles.letterCard]}>
            <View style={styles.letterCardHeader}>
              <Ionicons name="lock-closed-outline" size={s(26)} color={COLORS.warmGold} />
              <View style={styles.flex}>
                <Text style={styles.letterCardTitle}>Dein Brief ist versiegelt</Text>
                <Text style={styles.letterCardMeta}>
                  {`Er kommt am ${formatLetterDate(sealedLetter.deliverAt)} um 9:00 Uhr an.`}
                </Text>
              </View>
            </View>
            <View style={styles.letterCardActions}>
              <PressableScale onPress={() => handleDelete(sealedLetter)} hitSlop={s(8)}>
                <Text style={styles.letterDeleteText}>Brief löschen</Text>
              </PressableScale>
            </View>
          </View>
        ) : null}

        {!allComplete && !sealedLetter ? (
          <Text style={styles.letterInfoText}>
            Beantworte zuerst alle Leitfragen. Danach kannst du dir hier einen Brief schreiben.
          </Text>
        ) : null}
      </>
    );
    if (canWrite) {
      footer = <GoldButton label="Neuen Brief schreiben" onPress={() => setComposing(true)} />;
    }
  }

  return (
    <LeitfragenScreenFrame
      title="Brief an dich"
      titleAccessory={<LetterInfoButton />}
      subtitle="Für dein zukünftiges Ich"
      onBack={handleBack}
    >
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
        >
          {message ? (
            <View style={styles.errorBanner}>
              <Ionicons name="information-circle-outline" size={s(16)} color={COLORS.errorLight} />
              <Text style={styles.errorText}>{message}</Text>
              <PressableScale onPress={() => setMessage(null)} hitSlop={s(8)} activeScale={0.94}>
                <Ionicons name="close" size={s(16)} color={COLORS.textDim} />
              </PressableScale>
            </View>
          ) : null}
          {content}
        </ScrollView>
        {footer ? <View style={[styles.footer, keyboardVisible && styles.footerKeyboard]}>{footer}</View> : null}
      </KeyboardAvoidingView>
    </LeitfragenScreenFrame>
  );
}
