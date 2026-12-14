import LeitfragenLockGate from '../../../../features/tools/leitfragen/components/LeitfragenLockGate';
import LeitfragenLetterScreen from '../../../../features/tools/leitfragen/screens/LeitfragenLetterScreen';

export default function LeitfragenLetterRoute() {
  return (
    <LeitfragenLockGate>
      <LeitfragenLetterScreen />
    </LeitfragenLockGate>
  );
}
