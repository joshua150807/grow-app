import { View, Text, ImageBackground } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../../constants/colors';
import { LEITFRAGEN_PAGE_BG } from '../../../../constants/toolAssets';
import { s } from '../../../../constants/layout';
import PressableScale from '../../../../components/ui/PressableScale';
import { styles } from '../styles/leitfragenStyles';

// Gemeinsamer Rahmen aller Leitfragen-Screens: Sternenhimmel-Hintergrund + GROW-Header.
export default function LeitfragenScreenFrame({
  title,
  subtitle = null,
  counter = null,
  titleAccessory = null,
  onBack,
  children,
}) {
  return (
    <View style={styles.screen}>
      <ImageBackground
        source={LEITFRAGEN_PAGE_BG}
        style={styles.background}
        resizeMode="cover"
      >
        <View style={styles.backgroundOverlay}>
          <View style={styles.header}>
            {onBack ? (
              <View style={styles.headerBack}>
                <PressableScale
                  onPress={onBack}
                  style={styles.headerBackButton}
                  hitSlop={s(8)}
                  accessibilityRole="button"
                  accessibilityLabel="Zurück"
                >
                  <Ionicons name="chevron-back" size={s(28)} color={COLORS.softGold} />
                </PressableScale>
              </View>
            ) : null}
            <Text style={styles.headerEyebrow}>GROW</Text>
            {counter ? <Text style={styles.headerCounter}>{counter}</Text> : null}
            {title && titleAccessory ? (
              <View style={styles.headerTitleRow}>
                <Text style={[styles.headerTitle, styles.headerTitleInRow]}>{title}</Text>
                {titleAccessory}
              </View>
            ) : null}
            {title && !titleAccessory ? <Text style={styles.headerTitle}>{title}</Text> : null}
            {subtitle ? <Text style={styles.headerSubtitle}>{subtitle}</Text> : null}
          </View>
          {children}
        </View>
      </ImageBackground>
    </View>
  );
}
