import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { s, sv } from '../../../../constants/layout';
import PressableScale from '../../../../components/ui/PressableScale';
import NutritionScreen from '../components/NutritionScreen';
import { ErrorBanner } from '../components/NutritionParts';
import RecipeCard, { RECIPE_TAG_LABELS } from '../components/RecipeCard';
import RecipeScheduleSheet from '../components/RecipeScheduleSheet';
import { runAction, useNutritionQuery } from '../hooks/useNutritionQuery';
import { useRecipeScheduler } from '../hooks/useRecipeScheduler';
import { listRecipes, setRecipeBookmark } from '../services/nutritionApi';
import { N, nutritionStyles } from '../styles/nutritionStyles';

const FILTERS = [
  { value: null, label: 'Alle' },
  { value: 'high_protein', label: RECIPE_TAG_LABELS.high_protein },
  { value: 'quick', label: RECIPE_TAG_LABELS.quick },
  { value: 'vegetarian', label: RECIPE_TAG_LABELS.vegetarian },
  { value: 'bookmarked', label: 'Gemerkt' },
];

export default function NutritionRecipesScreen() {
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState(null);
  const [error, setError] = useState(null);
  const scheduler = useRecipeScheduler();

  useEffect(() => {
    const timer = setTimeout(() => setSearch(text.trim()), 300);
    return () => clearTimeout(timer);
  }, [text]);

  const query = useNutritionQuery(() => listRecipes({
    q: search || undefined,
    tag: filter && filter !== 'bookmarked' ? filter : undefined,
    bookmarked: filter === 'bookmarked' ? 'true' : undefined,
  }), `${search}|${filter}`);

  const recipes = query.data?.recipes ?? [];

  const toggleBookmark = async (recipe) => {
    const next = !recipe.bookmarked;
    const patch = (value) => query.setData((current) => current && ({
      ...current,
      recipes: current.recipes
        .map((item) => (item.id === recipe.id ? { ...item, bookmarked: value } : item))
        .filter((item) => filter !== 'bookmarked' || item.bookmarked),
    }));
    patch(next);
    const result = await runAction(() => setRecipeBookmark(recipe.id, next), 'Das Rezept konnte nicht gemerkt werden.');
    if (!result.ok) {
      setError(result.message);
      query.reload();
    }
  };

  const openRecipe = (recipe) => router.push({ pathname: '/tools/nutrition/recipe', params: { id: recipe.id } });

  return (
    <NutritionScreen
      title="Rezepte"
      subtitle="Leckere Rezepte, passend zu deinen Zielen."
      icon="restaurant-outline"
      activeTab="recipes"
      refreshing={query.refreshing}
      onRefresh={query.refresh}
    >
      <View style={styles.searchRow}>
        <Ionicons name="search-outline" size={s(18)} color={N.textDim} />
        <TextInput
          style={styles.searchInput}
          value={text}
          onChangeText={setText}
          placeholder="Rezept suchen"
          placeholderTextColor={N.textDim}
          returnKeyType="search"
          maxLength={80}
        />
        {text ? (
          <PressableScale onPress={() => setText('')} hitSlop={s(8)} activeScale={0.9} accessibilityLabel="Suche leeren">
            <Ionicons name="close-circle" size={s(18)} color={N.textDim} />
          </PressableScale>
        ) : null}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
        {FILTERS.map((option) => {
          const active = filter === option.value;
          return (
            <PressableScale key={option.label} style={[nutritionStyles.chip, active && nutritionStyles.chipActive]} onPress={() => setFilter(option.value)} activeScale={0.96}>
              <Text style={[nutritionStyles.chipText, active && nutritionStyles.chipTextActive]}>{option.label}</Text>
            </PressableScale>
          );
        })}
      </ScrollView>

      <ErrorBanner message={query.error ?? error} onRetry={query.error ? query.reload : null} />
      {scheduler.notice ? <Text style={nutritionStyles.hint}>{scheduler.notice}</Text> : null}
      {query.loading ? <ActivityIndicator color={N.gold} /> : null}

      {!query.loading && !query.error && recipes.length === 0 ? (
        <Text style={nutritionStyles.emptyText}>
          {filter === 'bookmarked' ? 'Du hast noch keine Rezepte gemerkt.' : 'Keine passenden Rezepte gefunden.'}
        </Text>
      ) : null}

      {recipes.map((recipe) => (
        <RecipeCard
          key={recipe.id}
          recipe={recipe}
          onOpen={openRecipe}
          onToggleBookmark={toggleBookmark}
          actionLabel="Eintragen"
          onAction={(item) => scheduler.open(item, 'diary')}
        />
      ))}

      <RecipeScheduleSheet
        recipe={scheduler.recipe}
        mode={scheduler.mode}
        onSubmit={scheduler.submit}
        onClose={scheduler.close}
      />
    </NutritionScreen>
  );
}

const styles = StyleSheet.create({
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(8),
    borderWidth: 1,
    borderColor: N.goldBorderSoft,
    borderRadius: s(16),
    paddingHorizontal: s(14),
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  searchInput: {
    flex: 1,
    color: N.text,
    paddingVertical: sv(11),
  },
  filters: {
    flexDirection: 'row',
    gap: s(8),
  },
});
