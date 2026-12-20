import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { s, sf, sv } from '../../../../constants/layout';
import PressableScale from '../../../../components/ui/PressableScale';
import InputSheet from '../components/InputSheet';
import NutritionScreen from '../components/NutritionScreen';
import { ErrorBanner, MacroSummary, SegmentedControl } from '../components/NutritionParts';
import { runAction, useNutritionQuery } from '../hooks/useNutritionQuery';
import { applyAdjustment, errorCode, getAdjustment, getGoals, saveGoals } from '../services/nutritionApi';
import { N, nutritionStyles } from '../styles/nutritionStyles';
import { formatInt, macrosFromKcal, toDayKey } from '../utils/nutritionFormat';

const MODES = [
  { value: 'suggestion', label: 'Empfehlung', icon: 'sparkles-outline' },
  { value: 'manual', label: 'Manuell', icon: 'create-outline' },
];

const REASON_ICONS = { weight: 'scale-outline', training: 'barbell-outline', goal: 'flag-outline' };

function signedKcal(value) {
  if (!value) return '±0 kcal';
  return `${value > 0 ? '+' : '−'}${formatInt(Math.abs(value))} kcal`;
}

export default function NutritionAdjustmentScreen() {
  const today = toDayKey();
  const query = useNutritionQuery(async () => {
    const [adjustment, goals] = await Promise.all([getAdjustment(today), getGoals()]);
    return { adjustment: adjustment.adjustment, goals: goals.goals };
  }, today);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [manualOpen, setManualOpen] = useState(false);

  const adjustment = query.data?.adjustment;
  const goals = query.data?.goals;
  const mode = goals?.adjust_mode ?? 'suggestion';

  const setMode = async (next) => {
    if (!goals || next === mode) return;
    query.setData((current) => current && ({ ...current, goals: { ...current.goals, adjust_mode: next } }));
    const { updated_at: _updatedAt, ...input } = goals;
    const result = await runAction(() => saveGoals({ ...input, adjust_mode: next }), 'Der Modus konnte nicht gespeichert werden.');
    if (!result.ok) {
      setError(result.message);
      query.reload();
    }
  };

  const apply = async () => {
    if (adjustment?.status !== 'ok') return;
    setBusy(true);
    setError(null);
    const result = await runAction(() => applyAdjustment(today, adjustment.suggested_kcal), 'Die Anpassung konnte nicht übernommen werden.');
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      if (errorCode(result.error) === 'NUTRITION_ADJUSTMENT_CHANGED') query.reload();
      return;
    }
    setNotice(`Neues Ziel: ${formatInt(result.result.goals.kcal)} kcal.`);
    query.reload();
  };

  const saveManual = async ({ kcal }) => {
    const { updated_at: _updatedAt, ...input } = goals;
    const rounded = Math.round(kcal);
    const result = await runAction(
      () => saveGoals({ ...input, kcal: rounded, ...macrosFromKcal(rounded, goals.protein_g) }),
      'Das Kalorienziel konnte nicht gespeichert werden.',
    );
    if (!result.ok) return result.message;
    setManualOpen(false);
    setNotice(`Neues Ziel: ${formatInt(rounded)} kcal.`);
    query.reload();
    return null;
  };

  return (
    <NutritionScreen
      title="Kalorienanpassung"
      subtitle="Vorschläge auf Basis deines Gewichtsverlaufs und Trainings – du entscheidest."
      icon="options-outline"
      refreshing={query.refreshing}
      onRefresh={query.refresh}
    >
      {query.loading ? <ActivityIndicator color={N.gold} /> : null}
      <ErrorBanner message={query.error ?? error} onRetry={query.error ? query.reload : null} />
      {notice ? <Text style={nutritionStyles.hint}>{notice}</Text> : null}

      {adjustment?.status === 'no_goals' ? (
        <View style={[nutritionStyles.card, styles.center]}>
          <Text style={[nutritionStyles.text, styles.textCenter]}>Lege zuerst dein Ernährungsziel fest. Danach kann Grow Anpassungen vorschlagen.</Text>
          <PressableScale style={nutritionStyles.primaryButton} onPress={() => router.push('/tools/nutrition/goals')} activeScale={0.98}>
            <Text style={nutritionStyles.primaryButtonText}>Ziele festlegen</Text>
          </PressableScale>
        </View>
      ) : null}

      {goals ? <SegmentedControl options={MODES} value={mode} onChange={setMode} /> : null}

      {goals && mode === 'manual' ? (
        <View style={[nutritionStyles.card, styles.gap]}>
          <Text style={nutritionStyles.textDim}>Aktuelles Ziel</Text>
          <Text style={styles.big}>{formatInt(goals.kcal)} kcal</Text>
          <Text style={nutritionStyles.text}>Im manuellen Modus änderst du dein Kalorienziel selbst. Makros werden passend neu verteilt, dein Proteinziel bleibt.</Text>
          <PressableScale style={nutritionStyles.primaryButton} onPress={() => setManualOpen(true)} activeScale={0.98}>
            <Text style={nutritionStyles.primaryButtonText}>Kalorienziel ändern</Text>
          </PressableScale>
        </View>
      ) : null}

      {goals && mode === 'suggestion' && adjustment?.status === 'not_enough_data' ? (
        <View style={[nutritionStyles.card, styles.gap]}>
          <Ionicons name="scale-outline" size={s(28)} color={N.gold} />
          <Text style={nutritionStyles.title}>Noch zu wenig Daten</Text>
          <Text style={nutritionStyles.text}>
            Für einen Vorschlag braucht Grow mindestens 3 Gewichtseinträge über 10 Tage.
            {` Bisher: ${adjustment.weigh_ins} Einträge`}
            {adjustment.needed_days > 0 ? `, noch ${adjustment.needed_days} Tage.` : '.'}
          </Text>
          <Text style={nutritionStyles.textDim}>Trag dein Gewicht in der Übersicht ein – am besten morgens, nüchtern.</Text>
        </View>
      ) : null}

      {goals && mode === 'suggestion' && adjustment?.status === 'ok' ? (
        <>
          <View style={[nutritionStyles.card, styles.gap]}>
            <View style={styles.compare}>
              <View style={styles.compareCell}>
                <Text style={nutritionStyles.textDim}>Aktuell</Text>
                <Text style={styles.big}>{formatInt(adjustment.current_kcal)}</Text>
                <Text style={nutritionStyles.textDim}>kcal</Text>
              </View>
              <Ionicons name="arrow-forward" size={s(22)} color={N.gold} />
              <View style={styles.compareCell}>
                <Text style={nutritionStyles.textDim}>Empfohlen</Text>
                <Text style={[styles.big, styles.gold]}>{formatInt(adjustment.suggested_kcal)}</Text>
                <Text style={nutritionStyles.textDim}>kcal</Text>
              </View>
            </View>
            <Text style={[styles.delta, styles.textCenter]}>{signedKcal(adjustment.delta_kcal)} pro Tag</Text>
          </View>

          <Text style={nutritionStyles.sectionTitle}>Warum?</Text>
          {adjustment.reasons.map((reason) => (
            <View key={reason.key} style={[nutritionStyles.cardSoft, styles.reason, !reason.applies && styles.reasonOff]}>
              <Ionicons name={REASON_ICONS[reason.key] ?? 'information-circle-outline'} size={s(20)} color={N.gold} />
              <View style={styles.flex}>
                <Text style={nutritionStyles.title}>{reason.label}</Text>
                <Text style={nutritionStyles.textDim}>{reason.detail}</Text>
              </View>
              {reason.applies ? <Ionicons name="checkmark-circle" size={s(18)} color={N.gold} /> : null}
            </View>
          ))}

          <Text style={nutritionStyles.sectionTitle}>Neue Makros</Text>
          <View style={nutritionStyles.card}>
            <MacroSummary totals={{ kcal: adjustment.suggested_kcal, ...adjustment.macros }} compact />
          </View>

          <PressableScale
            style={[nutritionStyles.primaryButton, (busy || adjustment.delta_kcal === 0) && nutritionStyles.disabled]}
            onPress={apply}
            disabled={busy || adjustment.delta_kcal === 0}
            activeScale={0.98}
            haptic="medium"
          >
            {busy ? <ActivityIndicator color="#1A1208" /> : (
              <Text style={nutritionStyles.primaryButtonText}>
                {adjustment.delta_kcal === 0 ? 'Du liegst im Plan' : 'Anpassung übernehmen'}
              </Text>
            )}
          </PressableScale>
        </>
      ) : null}

      <Text style={nutritionStyles.hint}>
        Grow ändert dein Ziel nie automatisch. Die Vorschläge sind Richtwerte und keine medizinische Beratung.
      </Text>

      <InputSheet
        visible={manualOpen}
        title="Kalorienziel"
        fields={[{ key: 'kcal', label: 'Kalorien pro Tag', unit: 'kcal', value: goals?.kcal, min: 800, max: 8000 }]}
        onSubmit={saveManual}
        onClose={() => setManualOpen(false)}
      />
    </NutritionScreen>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  center: {
    alignItems: 'center',
    gap: sv(12),
  },
  textCenter: {
    textAlign: 'center',
  },
  gap: {
    gap: sv(8),
  },
  big: {
    color: N.text,
    fontSize: sf(32),
    fontWeight: '800',
  },
  gold: {
    color: N.goldBright,
  },
  compare: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
  },
  compareCell: {
    alignItems: 'center',
  },
  delta: {
    color: N.gold,
    fontSize: sf(16),
    fontWeight: '700',
  },
  reason: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(12),
  },
  reasonOff: {
    opacity: 0.6,
  },
});
