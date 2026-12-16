import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, Keyboard, Pressable, ScrollView, Text, TextInput, View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { usePreventRemove } from 'expo-router/react-navigation';

import { COLORS } from '../../../../constants/colors';
import { TrainingV2StateView } from '../components/TrainingV2StateView';
import { TrainingV2CategoryTabs } from '../components/TrainingV2CategoryTabs';
import { TrainingV2UnitEditorCard } from '../components/TrainingV2UnitEditorCard';
import { useTrainingV2PlanDraft } from '../hooks/useTrainingV2PlanDraft';
import { useTrainingV2PlanEditor } from '../hooks/useTrainingV2PlanEditor';
import { TRAINING_V2_PLAN_CATEGORIES } from '../models/trainingV2ViewModel';
import { TrainingV2FixedHeader } from '../components/TrainingV2FixedHeader';
import { styles } from '../styles/trainingV2Styles';

function saveErrorMessage(saveError) {
  if (!saveError) return null;
  if (saveError.type === 'validation') {
    return saveError.issues.map((issue) => issue.message).join('\n');
  }
  return saveError.error?.message ?? 'Der Plan konnte nicht gespeichert werden.';
}

export default function TrainingV2PlanEditorScreen() {
  const params = useLocalSearchParams();
  const planId = Array.isArray(params.planId) ? params.planId[0] : params.planId;
  const rawCategory = Array.isArray(params.category) ? params.category[0] : params.category;
  const initialCategory = TRAINING_V2_PLAN_CATEGORIES.some((item) => item.key === rawCategory) ? rawCategory : 'gym';
  const [finishing, setFinishing] = useState(false);
  const finishingRef = useRef(false);
  const allowLeaveRef = useRef(false);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);
  const {
    mode,
    state,
    initialState,
    expectedVersion,
    dispatch,
    loading,
    loadError,
    retryLoad,
    dirty,
    saving,
    createPending,
    saveError,
    conflict,
    save,
    reloadAfterConflict,
    sourceTemplateId,
  } = useTrainingV2PlanEditor(planId, initialCategory);
  const draft = useTrainingV2PlanDraft({
    mode, planId, loading, state, dispatch, initialState, expectedVersion, dirty,
  });
  useEffect(() => {
    if (createPending) Keyboard.dismiss();
  }, [createPending]);

  // usePreventRemove is the native-stack-aware primitive: it feeds the current dirty state
  // into the same shared context native-stack itself reads before letting an interactive
  // swipe-back gesture commit, so a swipe is intercepted before the native pop finishes.
  // A hand-rolled navigation-event subscription only learns about the removal after the JS
  // bridge round-trip, which is too late for a gesture-driven pop and is exactly what caused
  // screens to disappear natively while still being tracked in JS navigation state.
  // Leaving goes through `repeat()`: since expo-router 58 it lifts the guard before re-dispatching
  // the blocked action; dispatching that action directly would be blocked again.
  usePreventRemove(dirty || saving || finishing, ({ repeat }) => {
    if (allowLeaveRef.current) {
      allowLeaveRef.current = false;
      repeat();
      return;
    }
    if (saving || finishingRef.current) return;
    Alert.alert(
      'Ungespeicherte Änderungen',
      createPending
        ? 'Der Plan wurde möglicherweise bereits angelegt. Erneutes Speichern prüft denselben Vorgang. Verwerfen entfernt nur den lokalen Entwurf, keinen möglicherweise gespeicherten Plan.'
        : 'Möchtest du den Editor ohne Speichern verlassen?',
      [
        { text: 'Weiter bearbeiten', style: 'cancel' },
        {
          text: 'Verwerfen',
          style: 'destructive',
          onPress: async () => {
            if (finishingRef.current) return;
            finishingRef.current = true;
            setFinishing(true);
            try {
              await draft.clearDraft();
              if (!mountedRef.current) return;
              dispatch({ type: 'HYDRATE', state: initialState });
              allowLeaveRef.current = true;
              repeat();
            } catch (error) {
              Alert.alert('Verwerfen nicht möglich', error.message ?? 'Der Entwurf konnte nicht entfernt werden. Bitte versuche es erneut.');
            } finally {
              finishingRef.current = false;
              setFinishing(false);
            }
          },
        },
      ],
    );
  });

  // A version-conflicting local draft is a decision the user must make explicitly — a
  // dismissible banner risks being scrolled past or ignored while the screen silently keeps
  // showing whichever state (server or draft) happened to be on screen already. A native,
  // non-cancelable alert forces an explicit choice before anything else can happen, and
  // neither the server state nor the draft is touched until one of its two actions runs.
  useEffect(() => {
    if (!draft.draftConflict) return;
    Alert.alert(
      'Entwurf gefunden',
      'Für diesen Plan gibt es einen lokalen Entwurf, der Server-Stand hat sich aber inzwischen geändert.',
      [
        { text: 'Entwurf behalten', onPress: draft.keepDraft },
        { text: 'Aktuellen Plan laden', onPress: draft.loadCurrentPlanInstead },
      ],
      { cancelable: false },
    );
  }, [draft.draftConflict, draft.keepDraft, draft.loadCurrentPlanInstead]);

  const handleSave = useCallback(async () => {
    if (finishingRef.current) return;
    finishingRef.current = true;
    setFinishing(true);
    try {
      const outcome = await save();
      if (!outcome.ok || !mountedRef.current) return;
      await draft.clearDraft();
      if (!mountedRef.current) return;
      allowLeaveRef.current = true;
      // A Grow copy returns to the template-keyed Grow view (save/activate stay available there).
      const growTemplateId = outcome.plan.sourceTemplateId ?? null;
      router.replace({
        pathname: '/tools/training-v2-plan-detail',
        params: growTemplateId ? { templateId: growTemplateId, planId: outcome.plan.id } : { planId: outcome.plan.id },
      });
    } catch (error) {
      Alert.alert('Entwurf konnte nicht bereinigt werden', error.message ?? 'Bitte versuche es erneut.');
    } finally {
      finishingRef.current = false;
      setFinishing(false);
    }
  }, [save, draft]);

  if (loading) {
    return <TrainingV2StateView loading />;
  }
  if (loadError) {
    return <TrainingV2StateView error={loadError} onRetry={retryLoad} />;
  }

  const errorMessage = saveErrorMessage(saveError);

  return (
    <View style={styles.screen}>
      <TrainingV2FixedHeader>
        <View style={styles.topRow}>
          <Text onPress={() => router.back()} style={styles.backText}>‹ Zurück</Text>
          <Text style={styles.title}>{mode === 'create' ? 'Neuer Plan' : 'Plan bearbeiten'}</Text>
        </View>
      </TrainingV2FixedHeader>
      <ScrollView contentContainerStyle={[styles.content, styles.contentBelowHeader]} style={styles.screen} keyboardShouldPersistTaps="handled" pointerEvents={saving || finishing ? 'none' : 'auto'}>
        {draft.persistenceError ? <Text style={styles.formErrorText}>{draft.persistenceError.message}</Text> : null}
        {sourceTemplateId ? <Text style={styles.formHint}>Du bearbeitest deine eigene Version. Der Grow-Plan bleibt für alle anderen unverändert.</Text> : null}
        {createPending ? <Text style={styles.formHint}>Die Planerstellung ist noch nicht abgeschlossen. Erneutes Speichern prüft denselben Vorgang; deine Eingaben bleiben dafür unverändert.</Text> : null}

        {draft.draftRestored && !draft.draftConflict ? (
          <View style={styles.conflictBanner}>
            <Text style={styles.conflictBannerText}>Entwurf wiederhergestellt.</Text>
            {!createPending ? <Pressable accessibilityRole="button" onPress={draft.dismissDraftNotice} style={styles.retryButton}>
              <Text style={styles.retryText}>Verwerfen</Text>
            </Pressable> : null}
          </View>
        ) : null}

        {conflict ? (
          <View style={styles.conflictBanner}>
            <Text style={styles.conflictBannerText}>
              Der Plan wurde in der Zwischenzeit auf dem Server geändert. Deine lokalen Änderungen wurden nicht überschrieben.
            </Text>
            <Pressable accessibilityRole="button" onPress={reloadAfterConflict} style={styles.retryButton}>
              <Text style={styles.retryText}>Aktuellen Serverstand laden</Text>
            </Pressable>
          </View>
        ) : null}

        {errorMessage && !conflict ? (
          <View style={styles.conflictBanner}>
            <Text style={styles.conflictBannerText}>{errorMessage}</Text>
          </View>
        ) : null}

        <View pointerEvents={createPending ? 'none' : 'auto'}>
        <View style={styles.formGroup}>
          <Text style={styles.formLabel}>Planname</Text>
          <TextInput
            editable={!createPending}
            onChangeText={(text) => dispatch({ type: 'SET_NAME', name: text })}
            placeholder="z. B. Push Pull Legs"
            placeholderTextColor="#6F6A77"
            style={styles.formInput}
            value={state.name}
          />
        </View>

        <View style={styles.formGroup}>
          <Text style={styles.formLabel}>Kategorie</Text>
          <TrainingV2CategoryTabs
            value={state.category ?? 'gym'}
            disabled={mode !== 'create' || createPending}
            onChange={(category) => dispatch({ type: 'SET_CATEGORY', category })}
          />
          {mode === 'edit' ? (
            <Text style={styles.formHint}>Die Kategorie wird beim Erstellen festgelegt.</Text>
          ) : null}
        </View>

        <View style={styles.formGroup}>
          <Text style={styles.formLabel}>Wochenziel</Text>
          <TextInput
            editable={mode === 'create' && !createPending}
            keyboardType="numeric"
            onChangeText={(text) => dispatch({ type: 'SET_WEEKLY_GOAL', weeklyGoal: text })}
            placeholder="z. B. 4"
            placeholderTextColor="#6F6A77"
            style={[styles.formInput, mode !== 'create' && styles.formInputDisabled]}
            value={state.weeklyGoal}
          />
          {mode === 'edit' ? (
            <Text style={styles.formHint}>Das Wochenziel kann in dieser Version nur beim Erstellen festgelegt werden.</Text>
          ) : null}
        </View>

        {state.units.map((unit, unitIndex) => (
          <TrainingV2UnitEditorCard
            key={unit.logicalUnitKey}
            canMoveDown={unitIndex < state.units.length - 1}
            canMoveUp={unitIndex > 0}
            dispatch={dispatch}
            index={unitIndex}
            unit={unit}
          />
        ))}

        <Pressable accessibilityRole="button" onPress={() => dispatch({ type: 'ADD_UNIT' })} style={styles.addButton}>
          <Text style={styles.addButtonText}>+ Einheit hinzufügen</Text>
        </Pressable>
        </View>

        <View style={styles.saveBar}>
          <Pressable
            accessibilityRole="button"
            disabled={saving || finishing}
            onPress={handleSave}
            style={[styles.saveButton, saving && styles.saveButtonDisabled]}
          >
            {saving ? (
              <ActivityIndicator color={COLORS.nearBlack} />
            ) : (
              <Text style={styles.saveButtonText}>
                {createPending ? 'Erstellung erneut prüfen' : mode === 'create' ? 'Plan erstellen' : 'Änderungen speichern'}
              </Text>
            )}
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}
