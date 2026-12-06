import { useEffect, useRef, useState } from 'react';
import { Animated, Image, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { COLORS } from '../../../constants/colors';
import { s, sf } from '../../../constants/layout';
import { getAvatarPreview, subscribeAvatarPreview } from '../utils/avatarPreview';

/**
 * Overlay for the profile picture preview (S19). A plain View with pointerEvents="none" instead of
 * a Modal: a Modal would take over the running touch, and releasing the finger must close it.
 */
export default function AvatarPreviewHost() {
  const { width, height } = useWindowDimensions();
  const [preview, setPreview] = useState(getAvatarPreview);
  const [shown, setShown] = useState(null);
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => subscribeAvatarPreview(setPreview), []);

  useEffect(() => {
    if (preview) {
      setShown(preview);
      Animated.spring(progress, { toValue: 1, useNativeDriver: true, speed: 22, bounciness: 6 }).start();
      return;
    }
    Animated.timing(progress, { toValue: 0, duration: 120, useNativeDriver: true }).start(({ finished }) => {
      if (finished) setShown(null);
    });
  }, [preview, progress]);

  if (!shown) return null;
  const size = Math.min(width * 0.78, height * 0.5, s(340));
  const scale = progress.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] });

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} accessibilityViewIsModal={false}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, { opacity: progress }]} />
      <View style={styles.center}>
        <Animated.View style={{ opacity: progress, transform: [{ scale }], alignItems: 'center' }}>
          <Image
            source={{ uri: shown.uri }}
            style={[styles.image, { width: size, height: size, borderRadius: size / 2 }]}
            accessibilityLabel={shown.username ? `Profilbild von ${shown.username}` : 'Profilbild'}
            accessibilityIgnoresInvertColors
          />
          {shown.username ? <Text style={styles.name} numberOfLines={1}>{shown.username}</Text> : null}
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { backgroundColor: 'rgba(0,0,0,0.78)' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  image: { backgroundColor: COLORS.darkCard2, borderWidth: 2, borderColor: COLORS.goldBorder },
  name: { marginTop: s(16), color: COLORS.textPrimary, fontSize: sf(17), fontWeight: '700' },
});
