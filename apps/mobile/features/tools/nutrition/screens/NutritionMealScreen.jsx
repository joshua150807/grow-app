import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { s, sf, sv } from '../../../../constants/layout';
import PressableScale from '../components/NutritionPressable';
import InputSheet from '../components/InputSheet';
import GlowCard from '../components/NutritionFrame';
import NutritionScreen from '../components/NutritionScreen';
import { ActionTile, ErrorBanner, FoodThumb, MacroLine, MacroSummary } from '../components/NutritionParts';
import { runAction, useNutritionQuery } from '../hooks/useNutritionQuery';
import { copyDay, deleteEntry, getDay, updateEntry } from '../services/nutritionApi';
import { N, nutritionStyles } from '../styles/nutritionStyles';
import { isMeal } from '../utils/nutritionMeals';
import { dayTitle, formatDecimal, isDayKey, MEAL_ICONS, MEAL_LABELS, shiftDay, toDayKey } from '../utils/nutritionFormat';

const SOURCE_LABELS = {
  photo: 'KI-Foto',
  recipe: 'Rezept',
  plan: 'Planer',
  copy: 'Kopiert',
  manual: 'Manuell',
};

export default function NutritionMealScreen() {
  const params = useLocalSearchParams();
  const day = isDayKey(params.day) ? params.day : toDayKey();
  const meal = isMeal(params.meal) ? params.meal : 'breakfast';
  const query = useNutritionQuery(() => getDay(day), `${day}:${meal}`);
  const [editing, setEditing] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState(null);

  const entries = useMemo(() => (query.data?.entries ?? []).filter((entry) => entry.meal === meal), [query.data, meal]);
  const totals = useMemo(() => entries.reduce((sum, entry) => ({
    kcal: sum.kcal + entry.kcal,
    protein_g: sum.protein_g + entry.protein_g,
    carbs_g: sum.carbs_g + entry.carbs_g,
    fat_g: sum.fat_g + entry.fat_g,
  }), { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 }), [entries]);

  const open = (pathname) => router.push({ pathname, params: { day, meal } });

  const remove = useCallback((entry) => {
    Alert.alert('Eintrag löschen?', `${entry.name} wird aus ${MEAL_LABELS[meal]} entfernt.`, [
      { text: 'Abbrechen', style: 'cancel' },
      {
        text: 'Löschen',
        style: 'destructive',
        onPress: async () => {
          setBusyId(entry.id);
          const result = await runAction(() => deleteEntry(entry.id), 'Der Eintrag konnte nicht gelöscht werden.');
          setBusyId(null);
          if (!result.ok) {
            setError(result.message);
            return;
          }
          setError(null);
          query.setData((current) => current && ({ ...current, entries: current.entries.filter((item) => item.id !== entry.id) }));
          query.reload();
        },
      },
    ]);
  }, [meal, query]);

  const saveAmount = async ({ amount }) => {
    const result = await runAction(() => updateEntry(editing.id, { amount_g: amount }), 'Die Menge konnte nicht gespeichert werden.');
    if (!result.ok) return result.message;
    setEditing(null);
    query.reload();
    return null;
  };

  const copyFromYesterday = async () => {
    const yesterday = shiftDay(day, -1);
    setError(null);
    const result = await runAction(() => copyDay(yesterday, day, meal), 'Die Mahlzeit konnte nicht kopiert werden.');
    if (!result.ok) {
      setError(result.message);
      return;
    }
    query.reload();
  };

  return (
    <NutritionScreen
      title={MEAL_LABELS[meal]}
      subtitle={dayTitle(day)}
      icon={MEAL_ICONS[meal]}
      refreshing={query.refreshing}
      onRefresh={query.refresh}
    >
      <ErrorBanner message={query.error ?? error} onRetry={query.error ? query.reload : null} />

      <GlowCard>
        <MacroSummary totals={totals} compact />
      </GlowCard>

      <View style={styles.actions}>
        <ActionTile icon="barcode-scan" iconFamily="mci" title="Barcode" subtitle="Produkt scannen" onPress={() => open('/tools/nutrition/barcode')} />
        <ActionTile icon="camera-outline" title="KI-Foto" subtitle="Mahlzeit erkennen" onPress={() => open('/tools/nutrition/photo')} highlighted />
        <ActionTile icon="search-outline" title="Suche" subtitle="Lebensmittel" onPress={() => open('/tools/nutrition/foods')} />
      </View>

      <View style={nutritionStyles.sectionHeader}>
        <Text style={nutritionStyles.sectionTitle}>Einträge</Text>
        <PressableScale onPress={() => open('/tools/nutrition/manual')} activeScale={0.96} hitSlop={s(8)}>
          <Text style={nutritionStyles.sectionAction}>+ Manuell</Text>
        </PressableScale>
      </View>

      {query.loading ? <ActivityIndicator color={N.gold} /> : null}

      {!query.loading && entries.length === 0 ? (
        <GlowCard variant="soft" radius={16} style={styles.empty}>
          <Text style={nutritionStyles.emptyText}>Noch nichts eingetragen.</Text>
          <PressableScale frame="pill" frameRadius={22} style={nutritionStyles.secondaryButton} onPress={copyFromYesterday} activeScale={0.97}>
            <Ionicons name="copy-outline" size={s(16)} color={N.gold} />
            <Text style={nutritionStyles.secondaryButtonText}>Wie gestern übernehmen</Text>
          </PressableScale>
        </GlowCard>
      ) : null}

      {entries.map((entry) => (
        <GlowCard key={entry.id} variant="soft" radius={16} style={styles.entry}>
          <FoodThumb meal={meal} size={48} />
          <View style={styles.entryText}>
            <Text style={nutritionStyles.title} numberOfLines={2}>{entry.name}</Text>
            <Text style={nutritionStyles.textDim}>
              {entry.amount_g ? `${formatDecimal(entry.amount_g, { keepZero: false })} g` : 'Portion'}
              {SOURCE_LABELS[entry.source] ? ` · ${SOURCE_LABELS[entry.source]}` : ''}
            </Text>
            <MacroLine kcal={entry.kcal} protein={entry.protein_g} carbs={entry.carbs_g} fat={entry.fat_g} style={styles.entryMacros} />
          </View>
          <View style={styles.entryActions}>
            {entry.amount_g ? (
              <PressableScale onPress={() => setEditing(entry)} activeScale={0.9} hitSlop={s(6)} accessibilityLabel="Menge ändern">
                <Ionicons name="create-outline" size={s(20)} color={N.gold} />
              </PressableScale>
            ) : null}
            {busyId === entry.id ? <ActivityIndicator color={N.gold} /> : (
              <PressableScale onPress={() => remove(entry)} activeScale={0.9} hitSlop={s(6)} accessibilityLabel="Eintrag löschen">
                <Ionicons name="trash-outline" size={s(20)} color={N.red} />
              </PressableScale>
            )}
          </View>
        </GlowCard>
      ))}

      <InputSheet
        visible={Boolean(editing)}
        title="Menge ändern"
        subtitle={editing?.name}
        fields={[{ key: 'amount', label: 'Menge', unit: 'g', value: editing?.amount_g, min: 1, max: 5000 }]}
        onSubmit={saveAmount}
        onClose={() => setEditing(null)}
      />
    </NutritionScreen>
  );
}

const styles = StyleSheet.create({
  actions: {
    flexDirection: 'row',
    gap: s(10),
  },
  empty: {
    alignItems: 'center',
    gap: sv(10),
  },
  entry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(12),
  },
  entryText: {
    flex: 1,
    gap: sv(2),
  },
  entryMacros: {
    fontSize: sf(11.5),
  },
  entryActions: {
    gap: sv(12),
    alignItems: 'center',
  },
});
