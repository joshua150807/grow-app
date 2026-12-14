import { useLocalSearchParams } from 'expo-router';

import LeitfragenLockGate from '../../../../features/tools/leitfragen/components/LeitfragenLockGate';
import LeitfragenAreaScreen from '../../../../features/tools/leitfragen/screens/LeitfragenAreaScreen';

function firstParam(value) {
  return Array.isArray(value) ? value[0] : value;
}

export default function LeitfragenAreaRoute() {
  const { areaKey, step } = useLocalSearchParams();
  const normalizedAreaKey = firstParam(areaKey);

  // key: Bereichswechsel per router.replace startet immer mit frischem State.
  return (
    <LeitfragenLockGate>
      <LeitfragenAreaScreen
        key={normalizedAreaKey}
        areaKey={normalizedAreaKey}
        initialStep={firstParam(step) ?? 0}
      />
    </LeitfragenLockGate>
  );
}
