import { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { s, sf, sv } from '../../../../constants/layout';
import PressableScale from '../components/NutritionPressable';
import InputSheet from '../components/InputSheet';
import GlowCard from '../components/NutritionFrame';
import NutritionScreen from '../components/NutritionScreen';
import { ErrorBanner, MacroLine, MacroSummary, ProgressBar, SegmentedControl } from '../components/NutritionParts';
import { runAction, useNutritionQuery } from '../hooks/useNutritionQuery';
import {
  applySavedDay,
  copyDay,
  createSavedDay,
  deleteSavedDay,
  getDay,
  getGoals,
  getHistory,
  listSavedDays,
  updateSavedDay,
} from '../services/nutritionApi';
import { N, nutritionStyles } from '../styles/nutritionStyles';
import {
  DEFAULT_GOALS,
  dayTitle,
  formatInt,
  longDayTitle,
  MEAL_LABELS,
  MEALS,
  progress,
  shiftDay,
  toDayKey,
} from '../utils/nutritionFormat';

export const DIARY_RANGES = [
  { value: 7, label: '7 Tage' },
  { value: 30, label: '30 Tage' },
  { value: 91, label: '3 Monate' },
  { value: 400, label: 'Alle' },
];

export default function NutritionDiaryScreen() {
  const today = toDayKey();
  const [range, setRange] = useState(7);
  const [selected, setSelected] = useState(null);
  const [saveOpen, setSaveOpen] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  const from = shiftDay(today, -(range - 1));
  const history = useNutritionQuery(async () => {
    const [result, goals, saved] = await Promise.all([getHistory(from, today), getGoals(), listSavedDays()]);
    return { ...result, goals: goals.goals ?? DEFAULT_GOALS, saved_days: saved.saved_days };
  }, `${from}|${today}`);
  const detail = useNutritionQuery(() => (selected ? getDay(selected) : Promise.resolve(null)), selected ?? 'none');

  const goals = history.data?.goals ?? DEFAULT_GOALS;
  const loggedDays = useMemo(
    () => (history.data?.days ?? []).filter((day) => day.entry_count > 0).sort((a, b) => (a.day < b.day ? 1 : -1)),
    [history.data],
  );
  const savedDays = useMemo(
    () => [...(history.data?.saved_days ?? [])].sort((a, b) => Number(b.is_starred) - Number(a.is_starred)),
    [history.data],
  );

  const report = (result, success) => {
    if (!result.ok) {
      setError(result.message);
      setNotice(null);
      return false;
    }
    setError(null);
    setNotice(success);
    history.reload();
    return true;
  };

  const copyToToday = (day) => {
    Alert.alert('Tag kopieren?', `Alle Einträge von ${dayTitle(day)} werden zu heute hinzugefügt.`, [
      { text: 'Abbrechen', style: 'cancel' },
      {
        text: 'Kopieren',
        onPress: async () => {
          const result = await runAction(() => copyDay(day, today), 'Der Tag konnte nicht kopiert werden.');
          report(result, `${result.result?.entries?.length ?? 0} Einträge zu heute kopiert.`);
        },
      },
    ]);
  };

  const saveDay = async ({ name }) => {
    const result = await runAction(() => createSavedDay(name, selected), 'Der Tag konnte nicht gespeichert werden.');
    if (!result.ok) return result.message;
    setSaveOpen(false);
    report(result, `„${name}“ gespeichert.`);
    return null;
  };

  const applySaved = (savedDay) => {
    Alert.alert('Tag verwenden?', `„${savedDay.name}“ wird zu heute hinzugefügt.`, [
      { text: 'Abbrechen', style: 'cancel' },
      {
        text: 'Verwenden',
        onPress: async () => {
          const result = await runAction(() => applySavedDay(savedDay.id, today), 'Der Tag konnte nicht übernommen werden.');
          report(result, `„${savedDay.name}“ zu heute hinzugefügt.`);
        },
      },
    ]);
  };

  const toggleStar = async (savedDay) => {
    const result = await runAction(() => updateSavedDay(savedDay.id, { is_starred: !savedDay.is_starred }), 'Konnte nicht gespeichert werden.');
    report(result, null);
  };

  const removeSavedDay = (savedDay) => {
    Alert.alert('Gespeicherten Tag löschen?', savedDay.name, [
      { text: 'Abbrechen', style: 'cancel' },
      {
        text: 'Löschen',
        style: 'destructive',
        onPress: async () => {
          const result = await runAction(() => deleteSavedDay(savedDay.id), 'Der Tag konnte nicht gelöscht werden.');
          report(result, null);
        },
      },
    ]);
  };

  const average = history.data?.average;
  const detailEntries = detail.data?.day === selected ? detail.data.entries : [];

  return (
    <NutritionScreen
      title="Tagebuch"
      subtitle="Deine Tage im Überblick – kopieren, speichern, wiederverwenden."
      icon="book-outline"
      activeTab="diary"
      refreshing={history.refreshing}
      onRefresh={history.refresh}
    >
      <SegmentedControl options={DIARY_RANGES} value={range} onChange={setRange} />
      <ErrorBanner message={history.error ?? error} onRetry={history.error ? history.reload : null} />
      {notice ? <Text style={nutritionStyles.hint}>{notice}</Text> : null}
      {history.loading ? <ActivityIndicator color={N.gold} /> : null}

      {history.data ? (
        <GlowCard>
          <View style={nutritionStyles.rowBetween}>
            <Text style={nutritionStyles.title}>Durchschnitt pro Tag</Text>
            <Text style={nutritionStyles.textDim}>{average?.logged_days ?? 0} Tage erfasst</Text>
          </View>
          <View style={nutritionStyles.hDivider} />
          {average ? <MacroSummary totals={average} compact /> : (
            <Text style={nutritionStyles.emptyText}>In diesem Zeitraum ist noch nichts eingetragen.</Text>
          )}
        </GlowCard>
      ) : null}

      {loggedDays.length > 0 ? <Text style={nutritionStyles.sectionTitle}>Tage</Text> : null}
      {loggedDays.map((day) => {
        const open = selected === day.day;
        return (
          <GlowCard key={day.day} variant="soft" radius={16} style={open ? styles.dayOpen : null}>
            <PressableScale onPress={() => setSelected(open ? null : day.day)} activeScale={0.99} accessibilityRole="button" accessibilityState={{ expanded: open }}>
              <View style={nutritionStyles.rowBetween}>
                <Text style={nutritionStyles.title}>{dayTitle(day.day)}</Text>
                <View style={[nutritionStyles.row, styles.dayKcal]}>
                  <Text style={nutritionStyles.value}>{formatInt(day.kcal)} kcal</Text>
                  <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={s(18)} color={N.gold} />
                </View>
              </View>
              <ProgressBar value={progress(day.kcal, goals.kcal)} height={6} style={styles.progress} />
              <MacroLine kcal={day.kcal} protein={day.protein_g} carbs={day.carbs_g} fat={day.fat_g} />
            </PressableScale>

            {open ? (
              <View style={styles.detail}>
                {detail.data?.day !== selected && !detail.error ? <ActivityIndicator color={N.gold} /> : null}
                <ErrorBanner message={detail.error} onRetry={detail.reload} />
                {MEALS.map((meal) => {
                  const items = detailEntries.filter((entry) => entry.meal === meal);
                  if (items.length === 0) return null;
                  return (
                    <View key={meal} style={styles.detailMeal}>
                      <Text style={styles.detailMealTitle}>{MEAL_LABELS[meal]}</Text>
                      {items.map((entry) => (
                        <View key={entry.id} style={nutritionStyles.rowBetween}>
                          <Text style={[nutritionStyles.text, styles.flex]} numberOfLines={1}>{entry.name}</Text>
                          <Text style={nutritionStyles.textDim}>{formatInt(entry.kcal)} kcal</Text>
                        </View>
                      ))}
                    </View>
                  );
                })}
                <View style={styles.detailButtons}>
                  {day.day !== today ? (
                    <PressableScale frame="pill" frameRadius={22} style={[nutritionStyles.secondaryButton, styles.flex]} onPress={() => copyToToday(day.day)} activeScale={0.97}>
                      <Ionicons name="copy-outline" size={s(16)} color={N.gold} />
                      <Text style={nutritionStyles.secondaryButtonText}>Tag kopieren</Text>
                    </PressableScale>
                  ) : null}
                  <PressableScale frame="pill" frameRadius={22} style={[nutritionStyles.secondaryButton, styles.flex]} onPress={() => setSaveOpen(true)} activeScale={0.97}>
                    <Ionicons name="bookmark-outline" size={s(16)} color={N.gold} />
                    <Text style={nutritionStyles.secondaryButtonText}>Speichern</Text>
                  </PressableScale>
                </View>
                <PressableScale onPress={() => router.push({ pathname: '/tools/nutrition', params: { day: day.day } })} activeScale={0.97}>
                  <Text style={[nutritionStyles.sectionAction, styles.center]}>Tag öffnen und bearbeiten</Text>
                </PressableScale>
              </View>
            ) : null}
          </GlowCard>
        );
      })}

      <View style={nutritionStyles.sectionHeader}>
        <Text style={nutritionStyles.sectionTitle}>Gespeicherte Tage</Text>
        <Text style={nutritionStyles.textDim}>{savedDays.length} / 30</Text>
      </View>
      {history.data && savedDays.length === 0 ? (
        <Text style={nutritionStyles.emptyText}>Öffne einen Tag und tippe auf „Speichern“, um ihn später wiederzuverwenden.</Text>
      ) : null}
      {savedDays.map((savedDay) => (
        <GlowCard key={savedDay.id} variant="soft" radius={16} style={styles.saved}>
          <PressableScale onPress={() => toggleStar(savedDay)} hitSlop={s(8)} activeScale={0.85} accessibilityLabel={savedDay.is_starred ? 'Markierung entfernen' : 'Markieren'}>
            <Ionicons name={savedDay.is_starred ? 'star' : 'star-outline'} size={s(20)} color={N.gold} />
          </PressableScale>
          <View style={styles.flex}>
            <Text style={nutritionStyles.title} numberOfLines={1}>{savedDay.name}</Text>
            <Text style={nutritionStyles.textDim}>
              {formatInt(savedDay.kcal)} kcal · {formatInt(savedDay.protein_g)} g Protein · {savedDay.items.length} Einträge
            </Text>
          </View>
          <PressableScale style={styles.useButton} onPress={() => applySaved(savedDay)} activeScale={0.95}>
            <Text style={styles.useButtonText}>Tag verwenden</Text>
          </PressableScale>
          <PressableScale onPress={() => removeSavedDay(savedDay)} hitSlop={s(8)} activeScale={0.85} accessibilityLabel="Gespeicherten Tag löschen">
            <Ionicons name="trash-outline" size={s(18)} color={N.textDim} />
          </PressableScale>
        </GlowCard>
      ))}

      <InputSheet
        visible={saveOpen}
        title="Tag speichern"
        subtitle={selected ? longDayTitle(selected) : null}
        fields={[{ key: 'name', label: 'Name', keyboard: 'text', value: selected ? `Mein ${longDayTitle(selected).split(',')[0]}` : '' }]}
        onSubmit={saveDay}
        onClose={() => setSaveOpen(false)}
      />
    </NutritionScreen>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  center: {
    textAlign: 'center',
  },
  dayOpen: {
    borderColor: N.gold,
  },
  dayKcal: {
    gap: s(6),
  },
  progress: {
    marginVertical: sv(7),
  },
  detail: {
    marginTop: sv(10),
    gap: sv(10),
  },
  detailMeal: {
    gap: sv(4),
  },
  detailMealTitle: {
    color: N.gold,
    fontSize: sf(13),
    fontWeight: '700',
  },
  detailButtons: {
    flexDirection: 'row',
    gap: s(10),
  },
  saved: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(10),
  },
  useButton: {
    borderRadius: s(16),
    borderWidth: 1,
    borderColor: N.gold,
    paddingHorizontal: s(12),
    paddingVertical: sv(6),
  },
  useButtonText: {
    color: N.gold,
    fontSize: sf(12.5),
    fontWeight: '700',
  },
});
