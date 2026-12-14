import LeitfragenLockGate from '../../../../features/tools/leitfragen/components/LeitfragenLockGate';
import LeitfragenArchiveScreen from '../../../../features/tools/leitfragen/screens/LeitfragenArchiveScreen';

export default function LeitfragenArchiveRoute() {
  return (
    <LeitfragenLockGate>
      <LeitfragenArchiveScreen />
    </LeitfragenLockGate>
  );
}
