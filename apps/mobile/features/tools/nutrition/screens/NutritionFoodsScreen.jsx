import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';

import { s, sf, sv } from '../../../../constants/layout';
import PressableScale from '../components/NutritionPressable';
import FoodAmountSheet from '../components/FoodAmountSheet';
import FoodCard from '../components/FoodCard';
import GlowCard, { FrameBackground } from '../components/NutritionFrame';
import NutritionScreen from '../components/NutritionScreen';
import { ErrorBanner } from '../components/NutritionParts';
import { useFoodAdder } from '../hooks/useFoodAdder';
import { runAction } from '../hooks/useNutritionQuery';
import { listFoods, nutritionErrorMessage, searchFoods, setFavorite } from '../services/nutritionApi';
import { N, nutritionStyles } from '../styles/nutritionStyles';
import { isMeal } from '../utils/nutritionMeals';
import { isDayKey, MEAL_LABELS, toDayKey } from '../utils/nutritionFormat';

const LISTS = [
  { key: 'recent', label: 'Zuletzt', icon: 'time-outline', empty: 'Hier erscheinen Lebensmittel, die du zuletzt eingetragen hast.' },
  { key: 'favorites', label: 'Favoriten', icon: 'star-outline', empty: 'Markiere Lebensmittel mit dem Stern, um sie hier zu sammeln.' },
  { key: 'frequent', label: 'Häufig', icon: 'stats-chart-outline', empty: 'Was du oft isst, landet automatisch hier.' },
];

const SEARCH_DELAY_MS = 350;

export default function NutritionFoodsScreen() {
  const params = useLocalSearchParams();
  const day = isDayKey(params.day) ? params.day : toDayKey();
  const meal = isMeal(params.meal) ? params.meal : 'breakfast';
  const [list, setList] = useState('recent');
  const [queryText, setQueryText] = useState('');
  const [foods, setFoods] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const requestRef = useRef(0);
  const adder = useFoodAdder(day);

  const searching = queryText.trim().length >= 2;

  const load = useCallback(async () => {
    const requestId = requestRef.current + 1;
    requestRef.current = requestId;
    setLoading(true);
    try {
      const result = searching ? await searchFoods(queryText.trim()) : await listFoods(list);
      if (requestRef.current !== requestId) return;
      setFoods(result?.foods ?? []);
      setNotice(result?.external_unavailable ? 'Die große Lebensmittel-Datenbank ist gerade nicht erreichbar. Du siehst nur Grow-Basiswerte und eigene Lebensmittel.' : null);
      setError(null);
    } catch (loadError) {
      if (requestRef.current !== requestId) return;
      setError(nutritionErrorMessage(loadError, 'Lebensmittel konnten nicht geladen werden.'));
    } finally {
      if (requestRef.current === requestId) setLoading(false);
    }
  }, [list, queryText, searching]);

  useEffect(() => {
    const timer = setTimeout(load, searching ? SEARCH_DELAY_MS : 0);
    return () => clearTimeout(timer);
  }, [load, searching]);

  const toggleFavorite = async (food) => {
    const next = !food.is_favorite;
    setFoods((current) => current.map((item) => (item.id === food.id ? { ...item, is_favorite: next } : item)));
    const result = await runAction(() => setFavorite(food.id, next), 'Favorit konnte nicht gespeichert werden.');
    if (!result.ok) {
      setFoods((current) => current.map((item) => (item.id === food.id ? { ...item, is_favorite: !next } : item)));
      setError(result.message);
    } else if (list === 'favorites' && !searching && !next) {
      setFoods((current) => current.filter((item) => item.id !== food.id));
    }
  };

  const activeList = LISTS.find((item) => item.key === list);

  return (
    <NutritionScreen
      title="Lebensmittel"
      subtitle="Suchen, tracken und deine Ernährung steuern."
      icon="silverware-fork-knife"
      iconFamily="mci"
      iconFrame="square"
    >
      <View style={styles.searchBox}>
        <FrameBackground variant="strong" radius={30} />
        <Ionicons name="search-outline" size={s(22)} color={N.gold} />
        <TextInput
          style={styles.searchInput}
          value={queryText}
          onChangeText={setQueryText}
          placeholder="Lebensmittel suchen"
          placeholderTextColor={N.textDim}
          returnKeyType="search"
          autoCorrect={false}
          maxLength={80}
          accessibilityLabel="Lebensmittel suchen"
        />
        {queryText ? (
          <PressableScale onPress={() => setQueryText('')} hitSlop={s(8)} activeScale={0.9} accessibilityLabel="Suche leeren">
            <Ionicons name="close-circle" size={s(20)} color={N.textDim} />
          </PressableScale>
        ) : null}
        <PressableScale
          onPress={() => router.push({ pathname: '/tools/nutrition/barcode', params: { day, meal } })}
          hitSlop={s(8)}
          activeScale={0.9}
          accessibilityLabel="Barcode scannen"
        >
          <MaterialCommunityIcons name="barcode-scan" size={s(26)} color={N.gold} />
        </PressableScale>
      </View>

      {!searching ? (
        <View style={styles.listTabs}>
          {LISTS.map((item) => (
            <PressableScale
              frame={list === item.key ? 'active' : 'pill'}
              frameRadius={22}
              key={item.key}
              style={[nutritionStyles.chip, styles.listTab, list === item.key && nutritionStyles.chipActive]}
              onPress={() => setList(item.key)}
              activeScale={0.96}
            >
              <Ionicons name={item.icon} size={s(17)} color={list === item.key ? N.goldBright : N.textSoft} />
              <Text style={[nutritionStyles.chipText, list === item.key && nutritionStyles.chipTextActive]}>{item.label}</Text>
            </PressableScale>
          ))}
        </View>
      ) : null}

      <Text style={nutritionStyles.textDim}>Eintragen in: {MEAL_LABELS[meal]}</Text>

      {adder.lastAdded ? (
        <GlowCard variant="soft" radius={16} style={styles.added}>
          <Ionicons name="checkmark-circle" size={s(20)} color={N.green} />
          <Text style={[nutritionStyles.text, styles.flex]} numberOfLines={2}>
            {adder.lastAdded.name} zu {MEAL_LABELS[adder.lastAdded.meal]} hinzugefügt.
          </Text>
          <PressableScale onPress={() => router.back()} activeScale={0.95}>
            <Text style={nutritionStyles.sectionAction}>Fertig</Text>
          </PressableScale>
        </GlowCard>
      ) : null}

      <ErrorBanner message={error} onRetry={load} />
      {notice ? <Text style={nutritionStyles.hint}>{notice}</Text> : null}

      {loading && foods.length === 0 ? <ActivityIndicator color={N.gold} style={styles.loader} /> : null}

      {!loading && foods.length === 0 && !error ? (
        <View style={styles.empty}>
          <Text style={nutritionStyles.emptyText}>
            {searching ? `Nichts gefunden für „${queryText.trim()}“.` : activeList.empty}
          </Text>
        </View>
      ) : null}

      {foods.map((food) => (
        <FoodCard key={food.id} food={food} onAdd={adder.open} onToggleFavorite={toggleFavorite} />
      ))}

      {searching || foods.length > 0 ? (
        <PressableScale
          frame="pill"
          frameRadius={22}
          style={nutritionStyles.secondaryButton}
          onPress={() => router.push({ pathname: '/tools/nutrition/manual', params: { day, meal, name: queryText.trim() } })}
          activeScale={0.97}
        >
          <Ionicons name="create-outline" size={s(18)} color={N.gold} />
          <Text style={nutritionStyles.secondaryButtonText}>Nicht dabei? Selbst eintragen</Text>
        </PressableScale>
      ) : null}

      {searching ? <Text style={nutritionStyles.hint}>Markenprodukte: Daten von Open Food Facts (ODbL).</Text> : null}

      <FoodAmountSheet food={adder.food} meal={meal} onSubmit={adder.submit} onClose={adder.close} />
    </NutritionScreen>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(10),
    borderRadius: s(30),
    backgroundColor: '#0A0510',
    shadowColor: '#E39A45',
    shadowOpacity: 0.35,
    shadowRadius: s(8),
    shadowOffset: { width: 0, height: 0 },
    paddingHorizontal: s(16),
    paddingVertical: sv(4),
  },
  searchInput: {
    flex: 1,
    color: N.text,
    fontSize: sf(17),
    paddingVertical: sv(10),
  },
  listTabs: {
    flexDirection: 'row',
    gap: s(8),
  },
  listTab: {
    flex: 1,
    justifyContent: 'center',
  },
  added: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(8),
  },
  loader: {
    marginTop: sv(20),
  },
  empty: {
    paddingVertical: sv(10),
  },
});
