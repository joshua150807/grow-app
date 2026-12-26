import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { s, sv } from '../../../../constants/layout';
import PressableScale from '../components/NutritionPressable';
import GlowCard from '../components/NutritionFrame';
import NutritionScreen from '../components/NutritionScreen';
import { ErrorBanner, MacroIcon, SegmentedControl } from '../components/NutritionParts';
import { runAction, useNutritionQuery } from '../hooks/useNutritionQuery';
import { getGoals, saveGoals } from '../services/nutritionApi';
import { N, nutritionStyles } from '../styles/nutritionStyles';
import { DEFAULT_GOALS, formatInt, macrosFromKcal, parseNumber } from '../utils/nutritionFormat';
import { validateGoalsForm } from '../utils/nutritionGoals';

const GOAL_TYPE_OPTIONS = [
  { value: 'lose', label: 'Abnehmen', icon: 'trending-down' },
  { value: 'maintain', label: 'Halten', icon: 'remove' },
  { value: 'gain', label: 'Aufbauen', icon: 'trending-up' },
];

const FIELDS = [
  { key: 'kcal', label: 'Kalorien', unit: 'kcal', macro: 'kcal' },
  { key: 'protein_g', label: 'Protein', unit: 'g', macro: 'protein' },
  { key: 'carbs_g', label: 'Kohlenhydrate', unit: 'g', macro: 'carbs' },
  { key: 'fat_g', label: 'Fett', unit: 'g', macro: 'fat' },
  { key: 'fiber_g', label: 'Ballaststoffe', unit: 'g', macro: 'fiber' },
  { key: 'water_ml', label: 'Wasser', unit: 'ml', macro: 'water' },
];

const toForm = (goals) => Object.fromEntries(FIELDS.map((field) => [field.key, String(goals[field.key] ?? '')]));

export default function NutritionGoalsScreen() {
  const query = useNutritionQuery(getGoals, 'goals');
  const [form, setForm] = useState(() => toForm(DEFAULT_GOALS));
  const [goalType, setGoalType] = useState(DEFAULT_GOALS.goal_type);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (!query.data || touched) return;
    const goals = query.data.goals ?? DEFAULT_GOALS;
    setForm(toForm(goals));
    setGoalType(goals.goal_type ?? 'maintain');
  }, [query.data, touched]);

  const update = (key, value) => {
    setTouched(true);
    setForm((current) => ({ ...current, [key]: value }));
  };

  const fromKcal = () => {
    const macros = macrosFromKcal(parseNumber(form.kcal), parseNumber(form.protein_g));
    setTouched(true);
    setForm((current) => ({
      ...current,
      carbs_g: String(macros.carbs_g),
      fat_g: String(macros.fat_g),
    }));
  };

  const save = async () => {
    const validation = validateGoalsForm(form);
    if (!validation.ok) {
      setError(validation.message);
      return;
    }
    setSaving(true);
    setError(null);
    const result = await runAction(() => saveGoals({
      ...validation.goals,
      goal_type: goalType,
      adjust_mode: query.data?.goals?.adjust_mode ?? 'suggestion',
    }), 'Die Ziele konnten nicht gespeichert werden.');
    setSaving(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    router.back();
  };

  const kcal = parseNumber(form.kcal) ?? 0;
  const macroKcal = (parseNumber(form.protein_g) ?? 0) * 4 + (parseNumber(form.carbs_g) ?? 0) * 4 + (parseNumber(form.fat_g) ?? 0) * 9;
  const mismatch = kcal > 0 && Math.abs(macroKcal - kcal) > kcal * 0.1;

  return (
    <NutritionScreen
      title="Ernährungsziel"
      subtitle="Kalorien, Makros und Wasser pro Tag."
      icon="bullseye-arrow"
      iconFamily="mci"
    >
      {query.loading ? <ActivityIndicator color={N.gold} /> : null}
      <ErrorBanner message={query.error} onRetry={query.reload} />

      <Text style={nutritionStyles.inputLabel}>Was ist dein Ziel?</Text>
      <SegmentedControl
        options={GOAL_TYPE_OPTIONS}
        value={goalType}
        onChange={(value) => {
          setTouched(true);
          setGoalType(value);
        }}
      />

      <GlowCard style={styles.form}>
        {FIELDS.map((field) => (
          <View key={field.key} style={styles.fieldRow}>
            <MacroIcon macro={field.macro} size={20} />
            <Text style={[nutritionStyles.text, styles.fieldLabel]}>{field.label}</Text>
            <TextInput
              style={[nutritionStyles.input, styles.fieldInput]}
              value={form[field.key]}
              onChangeText={(value) => update(field.key, value)}
              keyboardType="number-pad"
              maxLength={5}
              accessibilityLabel={field.label}
              selectTextOnFocus
            />
            <Text style={[nutritionStyles.textDim, styles.fieldUnit]}>{field.unit}</Text>
          </View>
        ))}
      </GlowCard>

      <PressableScale frame="pill" frameRadius={22} style={nutritionStyles.secondaryButton} onPress={fromKcal} activeScale={0.97}>
        <Ionicons name="calculator-outline" size={s(16)} color={N.gold} />
        <Text style={nutritionStyles.secondaryButtonText}>KH und Fett aus Kalorien berechnen</Text>
      </PressableScale>

      {mismatch ? (
        <Text style={nutritionStyles.hint}>
          Deine Makros ergeben {formatInt(macroKcal)} kcal – das weicht von {formatInt(kcal)} kcal ab.
        </Text>
      ) : null}

      <ErrorBanner message={error} />

      <PressableScale
        frame="button"
        frameRadius={26}
        style={[nutritionStyles.primaryButton, saving && nutritionStyles.disabled]}
        onPress={save}
        disabled={saving}
        activeScale={0.98}
        haptic="medium"
      >
        {saving ? <ActivityIndicator color="#1A1208" /> : <Text style={nutritionStyles.primaryButtonText}>Ziele speichern</Text>}
      </PressableScale>

      <Text style={nutritionStyles.hint}>
        Richtwerte, keine medizinische Beratung. Mit Vorerkrankungen sprich deine Ziele bitte mit einer Ärztin oder einem Arzt ab.
      </Text>
    </NutritionScreen>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: sv(10),
  },
  fieldRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(10),
  },
  fieldLabel: {
    flex: 1,
  },
  fieldInput: {
    width: s(92),
    textAlign: 'right',
    paddingVertical: sv(8),
  },
  fieldUnit: {
    width: s(30),
  },
});
