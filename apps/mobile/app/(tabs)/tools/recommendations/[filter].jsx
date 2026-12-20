import { useLocalSearchParams } from 'expo-router';

import RecommendationCategoryScreen from '../../../../features/tools/recommendations/screens/RecommendationCategoryScreen';

export default function RecommendationCategoryRoute() {
  const { filter, topic } = useLocalSearchParams();
  const normalizedFilter = Array.isArray(filter) ? filter[0] : filter;
  const normalizedTopic = Array.isArray(topic) ? topic[0] : topic;

  return (
    <RecommendationCategoryScreen
      key={`${normalizedFilter}:${normalizedTopic ?? ''}`}
      initialFilter={normalizedFilter}
      initialTopic={normalizedTopic}
    />
  );
}
