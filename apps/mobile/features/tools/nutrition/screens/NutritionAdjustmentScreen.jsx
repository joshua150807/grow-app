import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';

import { s, sf, sv } from '../../../../constants/layout';
import PressableScale from '../components/NutritionPressable';
import InputSheet from '../components/InputSheet';
import GlowCard from '../components/NutritionFrame';
import NutritionScreen from '../components/NutritionScreen';
import { ErrorBanner, MacroIcon, SegmentedControl } from '../components/NutritionParts';
import { runAction, useNutritionQuery } from '../hooks/useNutritionQuery';
import { applyAdjustment, errorCode, getAdjustment, getGoals, saveGoals } from '../services/nutritionApi';
import { N, nutritionStyles } from '../styles/nutritionStyles';
import { MACRO_COLORS } from '../utils/nutritionAnalytics';
import { formatInt, macrosFromKcal, toDayKey } from '../utils/nutritionFormat';

const MODES = [
  { value: 'suggestion', label: 'Empfehlung', icon: 'sparkles-outline' },
  { value: 'manual', label: 'Manuell', icon: 'create-outline' },
];

const REASON_ICONS = { weight: 'chart-bar', training: 'dumbbell', goal: 'bullseye-arrow' };

const MACROS = [
  { key: 'protein', grams: 'protein_g', label: 'Protein', kcal: 4 },
  { key: 'carbs', grams: 'carbs_g', label: 'Kohlenhydrate', kcal: 4 },
  { key: 'fat', grams: 'fat_g', label: 'Fett', kcal: 9 },
];

/** Makros mit Anteil an den Kalorien und Verteilungsbalken. */
function MacroSplit({ macros }) {
  const total = MACROS.reduce((sum, macro) => sum + macros[macro.grams] * macro.kcal, 0) || 1;
  return (
    <GlowCard style={styles.split}>
      <View style={[nutritionStyles.row, styles.splitHead]}>
        <MaterialCommunityIcons name="chart-pie" size={s(26)} color={N.gold} />
        <Text style={nutritionStyles.title}>Neue Makro-Verteilung</Text>
      </View>
      <View style={styles.line} />
      <View style={nutritionStyles.row}>
        {MACROS.map((macro, index) => (
          <View key={macro.key} style={[styles.splitCell, index > 0 && styles.splitBorder]}>
            <MacroIcon macro={macro.key} size={25} />
            <Text style={nutritionStyles.textDim}>{macro.label}</Text>
            <Text style={styles.splitValue}>{formatInt(macros[macro.grams])} g</Text>
            <Text style={nutritionStyles.textDim}>≈ {Math.round((macros[macro.grams] * macro.kcal * 100) / total)} %</Text>
          </View>
        ))}
      </View>
      <View style={styles.splitBar}>
        {MACROS.map((macro) => (
          <View key={macro.key} style={{ flex: macros[macro.grams] * macro.kcal, backgroundColor: MACRO_COLORS[macro.key] }} />
        ))}
      </View>
    </GlowCard>
  );
}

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
      icon="tune-variant"
      iconFamily="mci"
      iconFrame="none"
      hero="mountains"
      refreshing={query.refreshing}
      onRefresh={query.refresh}
    >
      {query.loading ? <ActivityIndicator color={N.gold} /> : null}
      <ErrorBanner message={query.error ?? error} onRetry={query.error ? query.reload : null} />
      {notice ? <Text style={nutritionStyles.hint}>{notice}</Text> : null}

      {adjustment?.status === 'no_goals' ? (
        <GlowCard style={styles.center}>
          <Text style={[nutritionStyles.text, styles.textCenter]}>Lege zuerst dein Ernährungsziel fest. Danach kann Grow Anpassungen vorschlagen.</Text>
          <PressableScale frame="button" frameRadius={26} style={nutritionStyles.primaryButton} onPress={() => router.push('/tools/nutrition/goals')} activeScale={0.98}>
            <Text style={nutritionStyles.primaryButtonText}>Ziele festlegen</Text>
          </PressableScale>
        </GlowCard>
      ) : null}

      {goals && mode === 'manual' ? (
        <GlowCard style={styles.gap}>
          <Text style={nutritionStyles.textDim}>Aktuelles Ziel</Text>
          <Text style={styles.big}>{formatInt(goals.kcal)} kcal</Text>
          <Text style={nutritionStyles.text}>Im manuellen Modus änderst du dein Kalorienziel selbst. Makros werden passend neu verteilt, dein Proteinziel bleibt.</Text>
          <PressableScale frame="button" frameRadius={26} style={nutritionStyles.primaryButton} onPress={() => setManualOpen(true)} activeScale={0.98}>
            <Text style={nutritionStyles.primaryButtonText}>Kalorienziel ändern</Text>
          </PressableScale>
        </GlowCard>
      ) : null}

      {goals && mode === 'suggestion' && adjustment?.status === 'not_enough_data' ? (
        <GlowCard style={styles.gap}>
          <Ionicons name="scale-outline" size={s(28)} color={N.gold} />
          <Text style={nutritionStyles.title}>Noch zu wenig Daten</Text>
          <Text style={nutritionStyles.text}>
            Für einen Vorschlag braucht Grow mindestens 3 Gewichtseinträge über 10 Tage.
            {` Bisher: ${adjustment.weigh_ins} Einträge`}
            {adjustment.needed_days > 0 ? `, noch ${adjustment.needed_days} Tage.` : '.'}
          </Text>
          <Text style={nutritionStyles.textDim}>Trag dein Gewicht in der Übersicht ein – am besten morgens, nüchtern.</Text>
        </GlowCard>
      ) : null}

      {goals && mode === 'suggestion' && adjustment?.status === 'ok' ? (
        <>
          <GlowCard galaxy style={styles.compare}>
            <View style={styles.compareCell}>
              <Text style={styles.compareLabel}>Aktuelles Ziel</Text>
              <View style={[nutritionStyles.row, styles.compareRow]}>
                <MacroIcon macro="kcal" size={26} />
                <Text style={styles.big}>{formatInt(adjustment.current_kcal)}</Text>
              </View>
              <Text style={nutritionStyles.textDim}>kcal, aktuell eingestellt</Text>
            </View>
            <MaterialCommunityIcons name="chevron-double-right" size={s(30)} color={N.gold} />
            <View style={styles.compareCell}>
              <Text style={styles.compareLabel}>Vorschlag</Text>
              <View style={[nutritionStyles.row, styles.compareRow]}>
                <MacroIcon macro="kcal" size={26} />
                <Text style={styles.big}>{formatInt(adjustment.suggested_kcal)}</Text>
              </View>
              <Text style={styles.delta}>{signedKcal(adjustment.delta_kcal)} / Tag</Text>
            </View>
          </GlowCard>

          <Text style={nutritionStyles.sectionTitle}>Grund der Anpassung</Text>
          <GlowCard style={styles.reasons}>
            {adjustment.reasons.map((reason, index) => (
              <View key={reason.key} style={[styles.reason, index > 0 && styles.reasonBorder, !reason.applies && styles.reasonOff]}>
                <MaterialCommunityIcons name={REASON_ICONS[reason.key] ?? 'information-outline'} size={s(27)} color={N.gold} />
                <View style={styles.flex}>
                  <Text style={styles.reasonTitle}>{reason.label}</Text>
                  <Text style={nutritionStyles.textDim}>{reason.detail}</Text>
                </View>
                {reason.applies ? <Ionicons name="checkmark-circle" size={s(24)} color={N.gold} /> : null}
              </View>
            ))}
          </GlowCard>

          <MacroSplit macros={adjustment.macros} />
        </>
      ) : null}

      {goals ? (
        <>
          <View style={[nutritionStyles.row, styles.modeTitle]}>
            <MaterialCommunityIcons name="lightning-bolt-outline" size={s(24)} color={N.gold} />
            <Text style={nutritionStyles.sectionTitle}>Anpassungsmodus</Text>
          </View>
          <SegmentedControl options={MODES} value={mode} onChange={setMode} />
        </>
      ) : null}

      <GlowCard variant="soft" radius={16} style={styles.info}>
        <Ionicons name="information-circle-outline" size={s(24)} color={N.gold} />
        <Text style={[nutritionStyles.textDim, styles.flex]}>
          Grow ändert dein Ziel nie automatisch. Die Vorschläge sind Richtwerte und keine medizinische Beratung.
        </Text>
      </GlowCard>

      {goals && mode === 'suggestion' && adjustment?.status === 'ok' ? (
        <>
          <PressableScale
            frame="button"
            frameRadius={26}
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
    fontSize: sf(27),
    fontWeight: '800',
  },
  compare: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: s(8),
  },
  compareCell: {
    flex: 1,
    alignItems: 'center',
    gap: sv(3),
  },
  compareRow: {
    gap: s(5),
  },
  compareLabel: {
    color: '#F5D9A6',
    fontSize: sf(14),
    fontWeight: '600',
  },
  delta: {
    color: N.green,
    fontSize: sf(14),
    fontWeight: '600',
  },
  reasons: {
    paddingVertical: sv(4),
  },
  reason: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(16),
    paddingVertical: sv(9),
  },
  reasonBorder: {
    borderTopWidth: 1,
    borderTopColor: N.goldBorderSoft,
  },
  reasonOff: {
    opacity: 0.55,
  },
  reasonTitle: {
    color: N.text,
    fontSize: sf(15),
    fontWeight: '600',
  },
  split: {
    gap: sv(10),
  },
  splitHead: {
    gap: s(12),
  },
  line: {
    height: 1,
    backgroundColor: N.goldBorderSoft,
  },
  splitCell: {
    flex: 1,
    alignItems: 'center',
    gap: sv(1),
  },
  splitBorder: {
    borderLeftWidth: 1,
    borderLeftColor: N.goldBorderSoft,
  },
  splitValue: {
    color: N.text,
    fontSize: sf(18),
    fontWeight: '800',
  },
  splitBar: {
    flexDirection: 'row',
    height: sv(11),
    borderRadius: s(6),
    overflow: 'hidden',
  },
  modeTitle: {
    gap: s(10),
  },
  info: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(12),
  },
});
