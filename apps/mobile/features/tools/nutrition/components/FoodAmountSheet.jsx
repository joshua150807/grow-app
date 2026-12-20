import { useEffect, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { s, sf, sv } from '../../../../constants/layout';
import PressableScale from '../../../../components/ui/PressableScale';
import { N, nutritionStyles } from '../styles/nutritionStyles';
import { formatDecimal, formatInt, MEAL_LABELS, MEALS, nutrientsFor, parseNumber } from '../utils/nutritionFormat';
import { FoodThumb } from './NutritionParts';

/**
 * Menge und Mahlzeit für ein Lebensmittel wählen. Die Vorschau rechnet lokal; gespeichert wird
 * nur food_id + Menge, die Nährwerte rechnet das Backend.
 */
export default function FoodAmountSheet({ food, meal, onSubmit, onClose, submitLabel = 'Hinzufügen' }) {
  const [amount, setAmount] = useState('100');
  const [selectedMeal, setSelectedMeal] = useState(meal ?? 'breakfast');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!food) return;
    setAmount(String(food.serving_g ?? 100).replace('.', ','));
    setSelectedMeal(meal ?? 'breakfast');
    setError(null);
    setBusy(false);
  }, [food, meal]);

  const grams = parseNumber(amount);
  const preview = useMemo(() => (food && grams ? nutrientsFor(food, grams) : null), [food, grams]);

  const quick = useMemo(() => {
    if (!food) return [];
    const options = [{ label: '100 g', grams: 100 }];
    if (food.serving_g && food.serving_g !== 100) {
      options.unshift({ label: `${food.serving_label ?? 'Portion'} (${formatDecimal(food.serving_g, { keepZero: false })} g)`, grams: food.serving_g });
    }
    [50, 150, 200].forEach((value) => {
      if (!options.some((option) => option.grams === value)) options.push({ label: `${value} g`, grams: value });
    });
    return options;
  }, [food]);

  const submit = async () => {
    if (!grams || grams < 1 || grams > 5000) {
      setError('Bitte gib eine Menge zwischen 1 und 5.000 g ein.');
      return;
    }
    setBusy(true);
    const message = await onSubmit({ amountG: Math.round(grams * 10) / 10, meal: selectedMeal });
    setBusy(false);
    if (typeof message === 'string') setError(message);
  };

  return (
    <Modal visible={Boolean(food)} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <Pressable style={nutritionStyles.modalBackdrop} onPress={onClose}>
          <Pressable style={nutritionStyles.sheet} onPress={() => {}}>
            {food ? (
              <>
                <View style={styles.head}>
                  <FoodThumb uri={food.image_url} size={56} />
                  <View style={styles.flex}>
                    <Text style={nutritionStyles.title} numberOfLines={2}>{food.name}</Text>
                    <Text style={nutritionStyles.textDim}>
                      {food.brand ? `${food.brand} · ` : ''}{formatInt(food.kcal_100g)} kcal pro 100 g
                    </Text>
                  </View>
                </View>

                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsScroll}>
                  {quick.map((option) => (
                    <PressableScale
                      key={option.label}
                      style={[nutritionStyles.chip, grams === option.grams && nutritionStyles.chipActive]}
                      onPress={() => setAmount(String(option.grams).replace('.', ','))}
                      activeScale={0.96}
                    >
                      <Text style={[nutritionStyles.chipText, grams === option.grams && nutritionStyles.chipTextActive]}>{option.label}</Text>
                    </PressableScale>
                  ))}
                </ScrollView>

                <View style={styles.inputRow}>
                  <TextInput
                    style={[nutritionStyles.input, styles.flex]}
                    value={amount}
                    onChangeText={setAmount}
                    keyboardType="decimal-pad"
                    maxLength={7}
                    selectTextOnFocus
                    accessibilityLabel="Menge in Gramm"
                  />
                  <Text style={styles.unit}>g</Text>
                </View>

                <View style={styles.chips}>
                  {MEALS.map((option) => (
                    <PressableScale
                      key={option}
                      style={[nutritionStyles.chip, selectedMeal === option && nutritionStyles.chipActive]}
                      onPress={() => setSelectedMeal(option)}
                      activeScale={0.96}
                    >
                      <Text style={[nutritionStyles.chipText, selectedMeal === option && nutritionStyles.chipTextActive]}>{MEAL_LABELS[option]}</Text>
                    </PressableScale>
                  ))}
                </View>

                <View style={[nutritionStyles.cardSoft, styles.preview]}>
                  {[
                    ['kcal', preview ? formatInt(preview.kcal) : '–'],
                    ['Protein', preview ? `${formatDecimal(preview.protein_g, { keepZero: false })} g` : '–'],
                    ['KH', preview ? `${formatDecimal(preview.carbs_g, { keepZero: false })} g` : '–'],
                    ['Fett', preview ? `${formatDecimal(preview.fat_g, { keepZero: false })} g` : '–'],
                  ].map(([label, value]) => (
                    <View key={label} style={styles.previewCell}>
                      <Text style={nutritionStyles.value}>{value}</Text>
                      <Text style={nutritionStyles.textDim}>{label}</Text>
                    </View>
                  ))}
                </View>

                {food.source === 'off' ? (
                  <Text style={nutritionStyles.hint}>Nährwerte von Open Food Facts (ODbL). Bitte mit der Packung vergleichen.</Text>
                ) : null}
                {error ? <Text style={nutritionStyles.errorText}>{error}</Text> : null}

                <PressableScale
                  onPress={submit}
                  disabled={busy}
                  style={[nutritionStyles.primaryButton, busy && nutritionStyles.disabled]}
                  activeScale={0.98}
                  haptic="medium"
                >
                  <Text style={nutritionStyles.primaryButtonText}>{busy ? 'Speichert …' : `+ ${submitLabel}`}</Text>
                </PressableScale>
              </>
            ) : null}
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(12),
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: s(8),
  },
  chipsScroll: {
    flexDirection: 'row',
    gap: s(8),
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(10),
  },
  unit: {
    color: N.textSoft,
    fontSize: sf(16),
    marginRight: s(6),
  },
  preview: {
    flexDirection: 'row',
    paddingVertical: sv(10),
  },
  previewCell: {
    flex: 1,
    alignItems: 'center',
  },
});
