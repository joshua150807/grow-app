import { View, Image } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';

import { COLORS } from '../../../../constants/colors';
import { s } from '../../../../constants/layout';
import { styles } from '../styles/leitfragenStyles';

// Zeigt ein Bild oder – solange noch kein finales Bild existiert – einen dunklen Platzhalter.
export default function ImageSlot({ source, style, placeholderIcon = null, iconSize = s(56), children }) {
  return (
    <View style={[styles.imageFrame, style]}>
      {source ? (
        <Image source={source} style={styles.imageFill} resizeMode="cover" />
      ) : placeholderIcon ? (
        <View style={styles.placeholderCenter}>
          <MaterialCommunityIcons
            name={placeholderIcon}
            size={iconSize}
            color={COLORS.warmGold}
            style={styles.placeholderIcon}
          />
        </View>
      ) : null}
      {children}
    </View>
  );
}
