import { ImageBackground, StyleSheet, View } from 'react-native';
import { Stack, ThemeProvider } from 'expo-router';

import { TRAINING_PAGE_BG } from '../../../../constants/toolAssets';
import { TRANSPARENT_NAVIGATION_THEME } from '../../../../lib/navigationTheme';

export default function TrainingToolsLayout() {
  return (
    <ImageBackground
      source={TRAINING_PAGE_BG}
      style={styles.background}
      imageStyle={styles.backgroundImage}
      resizeMode="cover"
    >
      <View style={styles.overlay} />

      {/* The stack container must stay see-through, or it hides the image (SDK 58). */}
      <ThemeProvider value={TRANSPARENT_NAVIGATION_THEME}>
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: styles.stackContent,
          }}
        />
      </ThemeProvider>
    </ImageBackground>
  );
}

const styles = StyleSheet.create({
  background: {
    flex: 1,
  },
  backgroundImage: {
    opacity: 0.82,
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.28)',
  },
  stackContent: {
    backgroundColor: 'transparent',
  },
});
