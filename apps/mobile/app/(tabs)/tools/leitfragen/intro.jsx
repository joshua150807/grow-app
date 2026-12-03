import { useLocalSearchParams } from 'expo-router';

import LeitfragenIntroScreen from '../../../../features/tools/leitfragen/screens/LeitfragenIntroScreen';

export default function LeitfragenIntroRoute() {
  const { areaKey, step } = useLocalSearchParams();

  return (
    <LeitfragenIntroScreen
      nextAreaKey={Array.isArray(areaKey) ? areaKey[0] : areaKey}
      nextStep={Array.isArray(step) ? step[0] : step}
    />
  );
}
