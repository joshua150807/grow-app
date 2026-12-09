import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { s, sv } from '../../../../constants/layout';
import { styles } from '../styles/trainingV2Styles';

// Back control (and title row) that stays put while the content below scrolls, so leaving a
// screen never requires scrolling back up first. Uses the same top/side spacing the scroll
// content had before, so the screen looks unchanged at rest. Pair the scroll view with
// styles.contentBelowHeader.
export function TrainingV2FixedHeader({ children, style }) {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[styles.fixedHeader, {
        paddingTop: Math.max(sv(72), insets.top + sv(20)),
        paddingLeft: Math.max(s(20), insets.left + s(16)),
        paddingRight: Math.max(s(20), insets.right + s(16)),
      }, style]}
    >
      {children}
    </View>
  );
}
