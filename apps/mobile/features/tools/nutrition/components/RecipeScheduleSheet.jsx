import { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { s, sv } from '../../../../constants/layout';
import PressableScale from '../../../../components/ui/PressableScale';
import { nutritionStyles } from '../styles/nutritionStyles';
import { formatInt, MEAL_LABELS, MEALS, shiftDay, shortDate, toDayKey, weekdayShort } from '../utils/nutritionFormat';

const SERVINGS = [0.5, 1, 1.5, 2];

/**
 * Rezept ins Tagebuch (mode "diary") oder in den Planer (mode "plan") übernehmen:
 * Tag, Mahlzeit und Portionen wählen. onSubmit({ day, meal, servings }) → Fehlertext oder null.
 */
export default function RecipeScheduleSheet({ recipe, mode, initialDay, initialMeal, onSubmit, onClose }) {
  const today = toDayKey();
  const [day, setDay] = useState(initialDay ?? today);
  const [meal, setMeal] = useState(initialMeal ?? 'lunch');
  const [servings, setServings] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!recipe) return;
    setDay(initialDay ?? today);
    setMeal(initialMeal ?? recipe.meal_types?.[0] ?? 'lunch');
    setServings(1);
    setError(null);
    setBusy(false);
    // Nur beim Öffnen vorbelegen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recipe, mode]);

  const days = useMemo(() => {
    const start = mode === 'plan' ? today : shiftDay(today, -6);
    return Array.from({ length: mode === 'plan' ? 14 : 7 }, (_, index) => shiftDay(start, index));
  }, [mode, today]);

  const submit = async () => {
    setBusy(true);
    const message = await onSubmit({ day, meal, servings });
    setBusy(false);
    if (typeof message === 'string') setError(message);
  };

  return (
    <Modal visible={Boolean(recipe)} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={nutritionStyles.modalBackdrop} onPress={onClose}>
        <Pressable style={nutritionStyles.sheet} onPress={() => {}}>
          {recipe ? (
            <>
              <Text style={nutritionStyles.title}>{mode === 'plan' ? 'In den Planer' : 'Ins Tagebuch'}</Text>
              <Text style={nutritionStyles.textDim}>{recipe.title}</Text>

              <Text style={nutritionStyles.inputLabel}>Tag</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsScroll}>
                {days.map((option) => (
                  <PressableScale key={option} style={[nutritionStyles.chip, day === option && nutritionStyles.chipActive]} onPress={() => setDay(option)} activeScale={0.96}>
                    <Text style={[nutritionStyles.chipText, day === option && nutritionStyles.chipTextActive]}>
                      {option === today ? 'Heute' : `${weekdayShort(option)} ${shortDate(option)}`}
                    </Text>
                  </PressableScale>
                ))}
              </ScrollView>

              <Text style={nutritionStyles.inputLabel}>Mahlzeit</Text>
              <View style={styles.chips}>
                {MEALS.map((option) => (
                  <PressableScale key={option} style={[nutritionStyles.chip, meal === option && nutritionStyles.chipActive]} onPress={() => setMeal(option)} activeScale={0.96}>
                    <Text style={[nutritionStyles.chipText, meal === option && nutritionStyles.chipTextActive]}>{MEAL_LABELS[option]}</Text>
                  </PressableScale>
                ))}
              </View>

              <Text style={nutritionStyles.inputLabel}>Portionen</Text>
              <View style={styles.chips}>
                {SERVINGS.map((option) => (
                  <PressableScale key={option} style={[nutritionStyles.chip, servings === option && nutritionStyles.chipActive]} onPress={() => setServings(option)} activeScale={0.96}>
                    <Text style={[nutritionStyles.chipText, servings === option && nutritionStyles.chipTextActive]}>{String(option).replace('.', ',')}</Text>
                  </PressableScale>
                ))}
              </View>

              <Text style={nutritionStyles.hint}>
                {formatInt(recipe.kcal * servings)} kcal · {formatInt(recipe.protein_g * servings)} g Protein
              </Text>
              {error ? <Text style={nutritionStyles.errorText}>{error}</Text> : null}

              <PressableScale
                style={[nutritionStyles.primaryButton, busy && nutritionStyles.disabled]}
                onPress={submit}
                disabled={busy}
                activeScale={0.98}
                haptic="medium"
              >
                <Text style={nutritionStyles.primaryButtonText}>{busy ? 'Speichert …' : mode === 'plan' ? 'Einplanen' : 'Eintragen'}</Text>
              </PressableScale>
            </>
          ) : null}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: s(8),
  },
  chipsScroll: {
    flexDirection: 'row',
    gap: s(8),
    paddingBottom: sv(2),
  },
});
