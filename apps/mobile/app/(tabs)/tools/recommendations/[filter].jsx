import { useLocalSearchParams } from 'expo-router';

import RecommendationCategoryScreen from '../../../../features/tools/recommendations/screens/RecommendationCategoryScreen';

export default function RecommendationCategoryRoute() {
  const { filter } = useLocalSearchParams();
  const normalizedFilter = Array.isArray(filter) ? filter[0] : filter;

  return <RecommendationCategoryScreen key={normalizedFilter} initialFilter={normalizedFilter} />;
}
