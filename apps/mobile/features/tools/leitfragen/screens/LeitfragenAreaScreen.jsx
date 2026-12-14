import { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, Keyboard, KeyboardAvoidingView, Platform } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../../constants/colors';
import { s } from '../../../../constants/layout';
import PressableScale from '../../../../components/ui/PressableScale';
import { useLeitfragenAnswers } from '../hooks/useLeitfragenAnswers';
import { useLeitfragenProgress } from '../hooks/useLeitfragenProgress';
import { useSpeechDictation } from '../hooks/useSpeechDictation';
import { LEITFRAGEN_AREAS, getAreaByKey, getAreaIndex } from '../data/leitfragenAreas';
import { styles } from '../styles/leitfragenStyles';
import LeitfragenScreenFrame from '../components/LeitfragenScreenFrame';
import LeitfragenStepper from '../components/LeitfragenStepper';
import ScenarioStep from '../components/ScenarioStep';
import QuestionStep from '../components/QuestionStep';
import CompletionStep from '../components/CompletionStep';

function clampStep(step, max) {
  const parsed = Number.parseInt(step, 10);
  if (!Number.isFinite(parsed)) return 0;
  return Math.min(Math.max(parsed, 0), max);
}

// Ein Bereich = Step 0 (Szenario) → Step 1..n (Leitfragen) → Step n+1 (Abschluss).
export default function LeitfragenAreaScreen({ areaKey, initialStep = 0 }) {
  const area = getAreaByKey(areaKey) ?? LEITFRAGEN_AREAS[0];
  const areaIndex = getAreaIndex(area.key);
  const questionCount = area.questions.length;
  const completionStep = questionCount + 1;
  const nextArea = LEITFRAGEN_AREAS[areaIndex + 1] ?? null;

  const [step, setStep] = useState(() => clampStep(initialStep, questionCount));
  const [drafts, setDrafts] = useState({});

  const { answersByKey, saveAnswer, actionError, setActionError } = useLeitfragenAnswers();
  const { completedKeys, allComplete } = useLeitfragenProgress(answersByKey);

  const currentQuestion = step >= 1 && step <= questionCount ? area.questions[step - 1] : null;
  const currentQuestionKey = currentQuestion?.key ?? null;

  // Refs, damit beim Verlassen (auch per Swipe-Back/Unmount) der aktuelle Entwurf gespeichert wird.
  const latestRef = useRef({});
  const flushedRef = useRef({});
  latestRef.current = { currentQuestionKey, drafts, answersByKey, saveAnswer };

  const flushCurrentDraft = useCallback(() => {
    const { currentQuestionKey: key, drafts: currentDrafts, answersByKey: saved, saveAnswer: save } = latestRef.current;
    if (!key || typeof currentDrafts[key] !== 'string') return;

    const nextValue = currentDrafts[key].trim();
    const previousValue = flushedRef.current[key] ?? (saved[key]?.answer ?? '').trim();
    if (nextValue === previousValue) return;

    flushedRef.current[key] = nextValue;
    void save({ questionKey: key, answer: nextValue });
  }, []);

  useEffect(() => () => flushCurrentDraft(), [flushCurrentDraft]);

  const handleDictatedText = useCallback((text) => {
    const key = latestRef.current.currentQuestionKey;
    if (!key) return;
    setDrafts(prev => ({ ...prev, [key]: text }));
  }, []);

  const dictation = useSpeechDictation({ onText: handleDictatedText });
  const { cancel: cancelDictation } = dictation;

  const goToStep = useCallback((nextStep) => {
    cancelDictation();
    Keyboard.dismiss();
    flushCurrentDraft();
    setStep(nextStep);
  }, [cancelDictation, flushCurrentDraft]);

  const openArea = useCallback((targetKey) => {
    cancelDictation();
    flushCurrentDraft();
    if (targetKey === area.key) {
      setStep(0);
      return;
    }
    router.replace({ pathname: '/tools/leitfragen/[areaKey]', params: { areaKey: targetKey, step: '0' } });
  }, [area.key, cancelDictation, flushCurrentDraft]);

  const leaveArea = useCallback(() => {
    cancelDictation();
    flushCurrentDraft();
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/tools/leitfragen');
    }
  }, [cancelDictation, flushCurrentDraft]);

  // Szenario und Abschlussseite: der Pfeil verlässt den Bereich sofort.
  // In den Leitfragen geht er eine Frage zurück.
  const handleBack = useCallback(() => {
    if (step > 0 && step < completionStep) {
      goToStep(step - 1);
      return;
    }
    leaveArea();
  }, [completionStep, goToStep, leaveArea, step]);

  // Nach dem letzten Bereich (und allen beantworteten Fragen) geht es zum „Brief an dich“.
  const offerLetter = !nextArea && allComplete;

  const handleCompletionContinue = useCallback(() => {
    if (nextArea) {
      openArea(nextArea.key);
    } else if (offerLetter) {
      cancelDictation();
      flushCurrentDraft();
      router.replace('/tools/leitfragen/brief');
    } else {
      leaveArea();
    }
  }, [cancelDictation, flushCurrentDraft, leaveArea, nextArea, offerLetter, openArea]);

  const counter = `${areaIndex + 1} von ${LEITFRAGEN_AREAS.length}`;
  const isScenario = step === 0;

  const header = (
    <>
      <LeitfragenStepper
        activeKey={area.key}
        completedKeys={completedKeys}
        onSelect={openArea}
      />
      {actionError ? (
        <View style={styles.errorBanner}>
          <Ionicons name="alert-circle-outline" size={s(16)} color={COLORS.errorLight} />
          <Text style={styles.errorText}>{actionError}</Text>
          <PressableScale onPress={() => setActionError(null)} hitSlop={s(8)} activeScale={0.94}>
            <Ionicons name="close" size={s(16)} color={COLORS.textDim} />
          </PressableScale>
        </View>
      ) : null}
    </>
  );

  let content = null;

  if (isScenario) {
    content = (
      <ScenarioStep
        key={`scenario-${area.key}`}
        area={area}
        header={header}
        onContinue={() => goToStep(1)}
      />
    );
  } else if (currentQuestion) {
    const value = drafts[currentQuestion.key] ?? answersByKey[currentQuestion.key]?.answer ?? '';

    content = (
      <QuestionStep
        key={currentQuestion.key}
        areaIndex={areaIndex}
        areaCount={LEITFRAGEN_AREAS.length}
        question={currentQuestion}
        questionIndex={step - 1}
        header={header}
        value={value}
        onChangeText={text => setDrafts(prev => ({ ...prev, [currentQuestion.key]: text }))}
        dictation={dictation}
        onContinue={() => goToStep(step + 1)}
      />
    );
  } else if (step === completionStep) {
    content = (
      <CompletionStep
        key={`completion-${area.key}`}
        area={area}
        header={header}
        buttonLabel={nextArea
          ? `Weiter zu Bereich ${areaIndex + 2}`
          : offerLetter ? 'Brief an dich schreiben' : 'Zur Übersicht'}
        onContinue={handleCompletionContinue}
      />
    );
  }

  return (
    <LeitfragenScreenFrame
      counter={isScenario ? counter : null}
      title={isScenario ? area.title : 'Leitfragen'}
      subtitle={isScenario ? null : 'Reise durch dein Traumleben'}
      onBack={handleBack}
    >
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {content}
      </KeyboardAvoidingView>
    </LeitfragenScreenFrame>
  );
}
