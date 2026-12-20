import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { s, sv } from '../../../../constants/layout';
import PressableScale from '../../../../components/ui/PressableScale';
import NutritionScreen from '../components/NutritionScreen';
import { ErrorBanner, SegmentedControl } from '../components/NutritionParts';
import { runAction } from '../hooks/useNutritionQuery';
import { createCustomFood, createEntry } from '../services/nutritionApi';
import { N, nutritionStyles } from '../styles/nutritionStyles';
import { isMeal } from '../utils/nutritionMeals';
import { isDayKey, MEAL_LABELS, MEALS, parseNumber, toDayKey } from '../utils/nutritionFormat';

function Field({ label, value, onChange, unit, keyboard = 'decimal-pad', placeholder, half = false }) {
  return (
    <View style={half ? styles.half : null}>
      <Text style={nutritionStyles.inputLabel}>{label}</Text>
      <View style={styles.inputRow}>
        <TextInput
          style={[nutritionStyles.input, styles.flex]}
          value={value}
          onChangeText={onChange}
          keyboardType={keyboard}
          placeholder={placeholder}
          placeholderTextColor={N.textDim}
          maxLength={keyboard === 'default' ? 160 : 14}
        />
        {unit ? <Text style={nutritionStyles.text}>{unit}</Text> : null}
      </View>
    </View>
  );
}

const LIMITS = { kcal: 10000, protein: 1000, carbs: 1000, fat: 1000, fiber: 1000 };
const LIMITS_100G = { kcal: 950, protein: 100, carbs: 100, fat: 100, fiber: 100 };

/**
 * Eigene Werte eintragen: entweder nur für diese Mahlzeit oder als eigenes Lebensmittel
 * (Werte pro 100 g, wiederverwendbar und per Barcode auffindbar).
 */
export default function NutritionManualEntryScreen() {
  const params = useLocalSearchParams();
  const day = isDayKey(params.day) ? params.day : toDayKey();
  const barcode = typeof params.barcode === 'string' && /^[0-9]{6,14}$/.test(params.barcode) ? params.barcode : null;
  const [mode, setMode] = useState(barcode ? 'food' : 'meal');
  const [meal, setMeal] = useState(isMeal(params.meal) ? params.meal : 'breakfast');
  const [values, setValues] = useState({
    name: typeof params.name === 'string' ? params.name.slice(0, 160) : '',
    brand: '',
    amount: mode === 'food' ? '100' : '',
    kcal: '',
    protein: '',
    carbs: '',
    fat: '',
    fiber: '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const set = (key) => (text) => setValues((current) => ({ ...current, [key]: text }));
  const perHundred = mode === 'food';

  const submit = async () => {
    const name = values.name.trim();
    if (!name) {
      setError('Bitte gib einen Namen ein.');
      return;
    }
    const limits = perHundred ? LIMITS_100G : LIMITS;
    const numbers = {};
    for (const key of ['kcal', 'protein', 'carbs', 'fat', 'fiber']) {
      const raw = values[key];
      const number = raw.trim() === '' ? (key === 'kcal' ? null : 0) : parseNumber(raw);
      if (number === null || number < 0 || number > limits[key]) {
        setError(key === 'kcal' ? `Bitte gib die Kalorien an (0 bis ${limits.kcal}).` : 'Bitte prüfe die Nährwerte.');
        return;
      }
      numbers[key] = number;
    }
    const amount = values.amount.trim() === '' ? null : parseNumber(values.amount);
    if ((perHundred && (!amount || amount < 1 || amount > 5000)) || (!perHundred && amount !== null && (amount < 1 || amount > 5000))) {
      setError('Bitte gib eine Menge zwischen 1 und 5.000 g an.');
      return;
    }

    setBusy(true);
    setError(null);
    const result = await runAction(async () => {
      if (!perHundred) {
        return createEntry({
          kind: 'manual', day, meal, name, amount_g: amount,
          kcal: numbers.kcal, protein_g: numbers.protein, carbs_g: numbers.carbs, fat_g: numbers.fat, fiber_g: numbers.fiber,
        });
      }
      const created = await createCustomFood({
        name,
        brand: values.brand.trim() || null,
        barcode,
        kcal_100g: numbers.kcal,
        protein_100g: numbers.protein,
        carbs_100g: numbers.carbs,
        fat_100g: numbers.fat,
        fiber_100g: numbers.fiber,
      });
      return createEntry({ kind: 'food', day, meal, food_id: created.food.id, amount_g: amount });
    }, 'Der Eintrag konnte nicht gespeichert werden.');
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    router.back();
  };

  return (
    <NutritionScreen title="Selbst eintragen" subtitle={`${MEAL_LABELS[meal]} · eigene Werte`} icon="create-outline">
      <SegmentedControl
        value={mode}
        onChange={setMode}
        options={[
          { value: 'meal', label: 'Nur diese Mahlzeit' },
          { value: 'food', label: 'Eigenes Lebensmittel' },
        ]}
      />
      {barcode ? <Text style={nutritionStyles.hint}>Barcode {barcode} wird mit deinem Lebensmittel verknüpft.</Text> : null}

      <View style={styles.chips}>
        {MEALS.map((option) => (
          <PressableScale
            key={option}
            style={[nutritionStyles.chip, meal === option && nutritionStyles.chipActive]}
            onPress={() => setMeal(option)}
            activeScale={0.96}
          >
            <Text style={[nutritionStyles.chipText, meal === option && nutritionStyles.chipTextActive]}>{MEAL_LABELS[option]}</Text>
          </PressableScale>
        ))}
      </View>

      <View style={[nutritionStyles.card, styles.form]}>
        <Field label="Name" value={values.name} onChange={set('name')} keyboard="default" placeholder="z. B. Hähnchen-Bowl" />
        {perHundred ? <Field label="Marke (optional)" value={values.brand} onChange={set('brand')} keyboard="default" /> : null}
        <Field
          label={perHundred ? 'Gegessene Menge' : 'Menge (optional)'}
          value={values.amount}
          onChange={set('amount')}
          unit="g"
        />
        <Text style={nutritionStyles.title}>{perHundred ? 'Nährwerte pro 100 g' : 'Nährwerte gesamt'}</Text>
        <View style={styles.grid}>
          <Field half label="Kalorien" value={values.kcal} onChange={set('kcal')} unit="kcal" />
          <Field half label="Protein" value={values.protein} onChange={set('protein')} unit="g" />
          <Field half label="Kohlenhydrate" value={values.carbs} onChange={set('carbs')} unit="g" />
          <Field half label="Fett" value={values.fat} onChange={set('fat')} unit="g" />
          <Field half label="Ballaststoffe" value={values.fiber} onChange={set('fiber')} unit="g" />
        </View>
      </View>

      <ErrorBanner message={error} />

      <PressableScale
        onPress={submit}
        disabled={busy}
        style={[nutritionStyles.primaryButton, busy && nutritionStyles.disabled]}
        activeScale={0.98}
        haptic="medium"
      >
        <Text style={nutritionStyles.primaryButtonText}>{busy ? 'Speichert …' : '+ Hinzufügen'}</Text>
      </PressableScale>
    </NutritionScreen>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: s(8),
  },
  form: {
    gap: sv(12),
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(8),
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: s(10),
    rowGap: sv(10),
  },
  half: {
    width: '47%',
  },
});
