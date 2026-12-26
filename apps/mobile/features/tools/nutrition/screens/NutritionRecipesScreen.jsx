import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';

import { s, sf, sv } from '../../../../constants/layout';
import PressableScale from '../components/NutritionPressable';
import NutritionScreen from '../components/NutritionScreen';
import { ErrorBanner } from '../components/NutritionParts';
import { FrameBackground } from '../components/NutritionFrame';
import RecipeCard from '../components/RecipeCard';
import { runAction, useNutritionQuery } from '../hooks/useNutritionQuery';
import { listRecipes, setRecipeBookmark } from '../services/nutritionApi';
import { N, nutritionStyles } from '../styles/nutritionStyles';

const FILTERS = [
  { value: 'high_protein', label: 'Proteinreich', icon: 'arm-flex-outline' },
  { value: 'quick', label: 'Schnell', icon: 'lightning-bolt-outline' },
  { value: 'vegetarian', label: 'Vegetarisch', icon: 'leaf' },
];

export default function NutritionRecipesScreen() {
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState(null);
  const [error, setError] = useState(null);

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

  // Nochmal tippen hebt den Filter auf und zeigt wieder alle Rezepte.
  const toggleFilter = (value) => setFilter((current) => (current === value ? null : value));

  const openRecipe = (recipe) => router.push({ pathname: '/tools/nutrition/recipe', params: { id: recipe.id } });

  return (
    <NutritionScreen
      title="Rezepte"
      subtitle="Leckere Rezepte, passend zu deinen Zielen."
      icon="chef-hat"
      iconFamily="mci"
      actions={[{
        icon: filter === 'bookmarked' ? 'bookmark' : 'bookmark-outline',
        label: filter === 'bookmarked' ? 'Alle Rezepte zeigen' : 'Gemerkte Rezepte zeigen',
        onPress: () => toggleFilter('bookmarked'),
      }]}
      activeTab="recipes"
      refreshing={query.refreshing}
      onRefresh={query.refresh}
    >
      <View style={styles.searchRow}>
        <FrameBackground variant="soft" radius={26} />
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

      <View style={styles.filters}>
        {FILTERS.map((option) => {
          const active = filter === option.value;
          return (
            <PressableScale
              key={option.value}
              frame={active ? 'active' : 'pill'}
              frameRadius={22}
              style={[nutritionStyles.chip, styles.filter, active && nutritionStyles.chipActive]}
              onPress={() => toggleFilter(option.value)}
              activeScale={0.96}
              accessibilityState={{ selected: active }}
            >
              <MaterialCommunityIcons name={option.icon} size={s(18)} color={N.gold} />
              <Text style={[styles.filterText, active && nutritionStyles.chipTextActive]} numberOfLines={1} adjustsFontSizeToFit>{option.label}</Text>
            </PressableScale>
          );
        })}
      </View>

      <ErrorBanner message={query.error ?? error} onRetry={query.error ? query.reload : null} />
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
        />
      ))}
    </NutritionScreen>
  );
}

const styles = StyleSheet.create({
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(8),
    borderRadius: s(26),
    paddingHorizontal: s(16),
  },
  searchInput: {
    flex: 1,
    color: N.text,
    fontSize: sf(15),
    paddingVertical: sv(13),
  },
  filters: {
    flexDirection: 'row',
    gap: s(8),
  },
  filter: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: s(6),
    gap: s(5),
  },
  filterText: {
    color: N.textSoft,
    fontSize: sf(13),
  },
});
