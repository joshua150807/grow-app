import { useLocalSearchParams } from 'expo-router';

import LeitfragenLockGate from '../../../../features/tools/leitfragen/components/LeitfragenLockGate';
import LeitfragenIntroScreen from '../../../../features/tools/leitfragen/screens/LeitfragenIntroScreen';

export default function LeitfragenIntroRoute() {
  const { areaKey, step } = useLocalSearchParams();

  return (
    <LeitfragenLockGate>
      <LeitfragenIntroScreen
        nextAreaKey={Array.isArray(areaKey) ? areaKey[0] : areaKey}
        nextStep={Array.isArray(step) ? step[0] : step}
      />
    </LeitfragenLockGate>
  );
}
