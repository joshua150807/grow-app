/** Bilder aus den Design-Entwürfen (assets/nutrition). */
export const NUTRITION_IMAGES = {
  galaxy: require('../../../../assets/nutrition/galaxy.webp'),
  heroBowl: require('../../../../assets/nutrition/hero-bowl.webp'),
  headerShaker: require('../../../../assets/nutrition/header-shaker.webp'),
  headerMountains: require('../../../../assets/nutrition/header-mountains.webp'),
  mountainsLeft: require('../../../../assets/nutrition/mountains-left.webp'),
  mountainsRight: require('../../../../assets/nutrition/mountains-right.webp'),
  dumbbells: require('../../../../assets/nutrition/dumbbells.webp'),
  muscle: require('../../../../assets/nutrition/muscle.webp'),
  photoHero: require('../../../../assets/nutrition/photo-hero.webp'),
};

/** Symbolbild pro Mahlzeit (Übersicht), kein Foto der eingetragenen Lebensmittel. */
export const MEAL_IMAGES = {
  breakfast: require('../../../../assets/nutrition/meal-breakfast.webp'),
  lunch: require('../../../../assets/nutrition/meal-lunch.webp'),
  dinner: require('../../../../assets/nutrition/recipe-salmon.webp'),
  snack: require('../../../../assets/nutrition/meal-snack.webp'),
};

const RECIPE_IMAGES = {
  'goldene-chicken-bowl': require('../../../../assets/nutrition/recipe-chicken-bowl.webp'),
  'protein-pancakes': require('../../../../assets/nutrition/recipe-pancakes.webp'),
  'lachs-mit-gemuese': require('../../../../assets/nutrition/recipe-salmon.webp'),
  'haehnchen-avocado-bowl': require('../../../../assets/nutrition/recipe-chicken-avocado.webp'),
  'skyr-mit-beeren': require('../../../../assets/nutrition/food-skyr.webp'),
};

const FOOD_IMAGES = [
  [/^Hähnchenbrust/, require('../../../../assets/nutrition/food-chicken.webp')],
  [/^(Basmati)?reis \(gekocht\)/i, require('../../../../assets/nutrition/food-rice.webp')],
  [/^Avocado$/, require('../../../../assets/nutrition/food-avocado.webp')],
  [/^Skyr \(natur\)/, require('../../../../assets/nutrition/food-skyr.webp')],
  [/^Haferflocken/, require('../../../../assets/nutrition/food-oats.webp')],
  [/^Griechischer Joghurt/, require('../../../../assets/nutrition/food-yogurt.webp')],
  [/^Ei \(/, require('../../../../assets/nutrition/food-eggs.webp')],
  [/^Thunfisch \(Dose/, require('../../../../assets/nutrition/food-tuna.webp')],
  [/^Hüttenkäse$/, require('../../../../assets/nutrition/food-cottage.webp')],
];

/** Bild vom Server zuerst, sonst das mitgelieferte Bild zum Rezept, sonst null. */
export function recipeImage(recipe) {
  if (recipe?.image_url) return { uri: recipe.image_url };
  return RECIPE_IMAGES[recipe?.slug] ?? null;
}

/** Mitgelieferte Bilder nur für die Grow-Grundliste, nie für Markenprodukte oder eigene Einträge. */
export function foodImage(food) {
  if (food?.image_url) return { uri: food.image_url };
  if (food?.source !== 'grow') return null;
  return FOOD_IMAGES.find(([pattern]) => pattern.test(food.name))?.[1] ?? null;
}
