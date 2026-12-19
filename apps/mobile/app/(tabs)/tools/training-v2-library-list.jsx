import { TrainingV2Background } from '../../../features/tools/training-v2/components/TrainingV2Background';
import TrainingV2LibraryListScreen from '../../../features/tools/training-v2/screens/TrainingV2LibraryListScreen';

export default function TrainingV2LibraryListRoute() {
  return (
    <TrainingV2Background>
      <TrainingV2LibraryListScreen />
    </TrainingV2Background>
  );
}
