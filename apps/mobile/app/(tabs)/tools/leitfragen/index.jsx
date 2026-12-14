import LeitfragenLockGate from '../../../../features/tools/leitfragen/components/LeitfragenLockGate';
import LeitfragenOverviewScreen from '../../../../features/tools/leitfragen/screens/LeitfragenOverviewScreen';

export default function LeitfragenOverviewRoute() {
  return (
    <LeitfragenLockGate>
      <LeitfragenOverviewScreen />
    </LeitfragenLockGate>
  );
}
