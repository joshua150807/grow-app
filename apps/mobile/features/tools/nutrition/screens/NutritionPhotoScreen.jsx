import { useMemo, useState } from 'react';
import { ActivityIndicator, Image, Linking, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';

import { s, sf, sv } from '../../../../constants/layout';
import PressableScale from '../../../../components/ui/PressableScale';
import { getManipulator, pickerNeedsBase64 } from '../../../social/services/mediaUpload';
import InputSheet from '../components/InputSheet';
import NutritionScreen from '../components/NutritionScreen';
import { ErrorBanner, MacroSummary } from '../components/NutritionParts';
import { runAction } from '../hooks/useNutritionQuery';
import { analyzePhoto, createEntry } from '../services/nutritionApi';
import { N, nutritionStyles } from '../styles/nutritionStyles';
import { isMeal } from '../utils/nutritionMeals';
import { formatInt, isDayKey, MEAL_LABELS, MEALS, toDayKey } from '../utils/nutritionFormat';
import { scalePhotoItem, sumPhotoItems } from '../utils/nutritionPhoto';

const MAX_EDGE = 1024;
const MAX_BASE64 = 2_000_000;
const CONFIDENCE_LABELS = { low: 'unsicher', medium: 'ziemlich sicher', high: 'sicher' };

/** Foto aufnehmen/auswählen, verkleinert als JPEG (base64) zurückgeben. Null bei Abbruch. */
async function pickPhoto(source) {
  const camera = source === 'camera';
  const permission = camera
    ? await ImagePicker.requestCameraPermissionsAsync()
    : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) return { denied: true };
  const options = { mediaTypes: ['images'], quality: 0.8, base64: pickerNeedsBase64(), exif: false };
  const result = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  const asset = result.canceled ? null : result.assets?.[0];
  if (!asset?.uri) return null;

  const manipulator = getManipulator();
  if (manipulator) {
    const width = Number(asset.width) || 0;
    const height = Number(asset.height) || 0;
    const resize = Math.max(width, height) > MAX_EDGE
      ? [{ resize: width >= height ? { width: MAX_EDGE } : { height: MAX_EDGE } }]
      : [];
    const resized = await manipulator.manipulateAsync(asset.uri, resize, {
      compress: 0.7,
      format: manipulator.SaveFormat.JPEG,
      base64: true,
    });
    return { uri: resized.uri ?? asset.uri, base64: resized.base64, mediaType: 'image/jpeg' };
  }
  const mime = String(asset.mimeType ?? '').toLowerCase();
  const mediaType = ['image/png', 'image/webp'].includes(mime) ? mime : 'image/jpeg';
  return { uri: asset.uri, base64: asset.base64 ?? null, mediaType };
}

export default function NutritionPhotoScreen() {
  const params = useLocalSearchParams();
  const day = isDayKey(params.day) ? params.day : toDayKey();
  const [meal, setMeal] = useState(isMeal(params.meal) ? params.meal : 'lunch');
  const [photo, setPhoto] = useState(null);
  const [status, setStatus] = useState('idle'); // idle | analyzing | result | nofood | saving
  const [estimate, setEstimate] = useState(null);
  const [items, setItems] = useState([]);
  const [editIndex, setEditIndex] = useState(null);
  const [error, setError] = useState(null);
  const [permissionDenied, setPermissionDenied] = useState(false);

  const selected = useMemo(() => items.filter((item) => item.selected), [items]);
  const totals = useMemo(() => sumPhotoItems(selected), [selected]);

  const start = async (source) => {
    setError(null);
    setPermissionDenied(false);
    let picked;
    try {
      picked = await pickPhoto(source);
    } catch {
      setError('Das Foto konnte nicht geladen werden.');
      return;
    }
    if (!picked) return;
    if (picked.denied) {
      setPermissionDenied(true);
      return;
    }
    if (!picked.base64 || picked.base64.length > MAX_BASE64) {
      setError('Das Foto ist zu groß. Bitte nimm ein neues Foto auf.');
      return;
    }
    setPhoto(picked);
    setEstimate(null);
    setItems([]);
    setStatus('analyzing');
    const result = await runAction(() => analyzePhoto(toDayKey(), picked.base64, picked.mediaType), 'Das Foto konnte nicht ausgewertet werden.');
    if (!result.ok) {
      setError(result.message);
      setStatus('idle');
      return;
    }
    const next = result.result?.estimate;
    if (!next?.recognized) {
      setStatus('nofood');
      return;
    }
    setEstimate(next);
    setItems(next.items.map((item) => ({ ...item, selected: true })));
    setStatus('result');
  };

  const toggleItem = (index) => {
    setItems((current) => current.map((item, i) => (i === index ? { ...item, selected: !item.selected } : item)));
  };

  const saveItemAmount = ({ amount }) => {
    setItems((current) => current.map((item, i) => (i === editIndex ? scalePhotoItem(item, amount) : item)));
    setEditIndex(null);
    return null;
  };

  const save = async () => {
    if (selected.length === 0) return;
    setStatus('saving');
    setError(null);
    for (const item of selected) {
      // Nacheinander speichern, damit ein Fehler genau sagt, was schon eingetragen ist.
      const result = await runAction(() => createEntry({
        kind: 'manual',
        source: 'photo',
        day,
        meal,
        name: item.name,
        amount_g: item.amount_g > 0 ? item.amount_g : null,
        kcal: item.kcal,
        protein_g: item.protein_g,
        carbs_g: item.carbs_g,
        fat_g: item.fat_g,
      }), 'Der Eintrag konnte nicht gespeichert werden.');
      if (!result.ok) {
        setError(result.message);
        setStatus('result');
        return;
      }
      setItems((current) => current.filter((entry) => entry !== item));
    }
    router.back();
  };

  const busy = status === 'analyzing' || status === 'saving';

  return (
    <NutritionScreen
      title="KI-Foto"
      subtitle="Foto machen – Grow schätzt Kalorien und Makros. Du prüfst und bestätigst."
      icon="camera-outline"
    >
      <View style={styles.photoFrame}>
        {photo?.uri ? <Image source={{ uri: photo.uri }} style={styles.photo} resizeMode="cover" /> : (
          <View style={styles.placeholder}>
            <Ionicons name="restaurant-outline" size={s(42)} color={N.gold} />
            <Text style={[nutritionStyles.text, styles.center]}>Fotografiere deine Mahlzeit von oben, mit dem ganzen Teller im Bild.</Text>
          </View>
        )}
        {status === 'analyzing' ? (
          <View style={styles.overlay}>
            <ActivityIndicator color={N.goldBright} size="large" />
            <Text style={nutritionStyles.title}>Mahlzeit wird erkannt …</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.buttonRow}>
        <PressableScale style={[nutritionStyles.primaryButton, styles.flex, busy && nutritionStyles.disabled]} onPress={() => start('camera')} disabled={busy} activeScale={0.98} haptic="medium">
          <Ionicons name="camera" size={s(18)} color="#1A1208" />
          <Text style={nutritionStyles.primaryButtonText}>{photo ? 'Neues Foto' : 'Foto aufnehmen'}</Text>
        </PressableScale>
        <PressableScale style={[nutritionStyles.secondaryButton, busy && nutritionStyles.disabled]} onPress={() => start('library')} disabled={busy} activeScale={0.97} accessibilityLabel="Foto aus Galerie">
          <Ionicons name="images-outline" size={s(18)} color={N.gold} />
          <Text style={nutritionStyles.secondaryButtonText}>Galerie</Text>
        </PressableScale>
      </View>

      {permissionDenied ? (
        <View style={[nutritionStyles.cardSoft, styles.center]}>
          <Text style={[nutritionStyles.text, styles.center]}>Grow braucht Zugriff auf Kamera bzw. Fotos. Das kannst du in den Einstellungen erlauben.</Text>
          <PressableScale onPress={() => Linking.openSettings()} activeScale={0.97}>
            <Text style={[nutritionStyles.sectionAction, styles.center, styles.settingsLink]}>Einstellungen öffnen</Text>
          </PressableScale>
        </View>
      ) : null}

      <ErrorBanner message={error} />

      {status === 'nofood' ? (
        <View style={nutritionStyles.cardSoft}>
          <Text style={[nutritionStyles.text, styles.center]}>Auf dem Foto wurde keine Mahlzeit erkannt. Versuch es mit einem neuen Foto oder trag die Mahlzeit über die Suche ein.</Text>
        </View>
      ) : null}

      {estimate && (status === 'result' || status === 'saving') ? (
        <>
          <View style={nutritionStyles.card}>
            <View style={nutritionStyles.rowBetween}>
              <View style={styles.flex}>
                <Text style={nutritionStyles.textDim}>Erkannt</Text>
                <Text style={styles.dish} numberOfLines={2}>{estimate.dish_name}</Text>
              </View>
              <View style={styles.badge}>
                <Ionicons name="sparkles" size={s(13)} color={N.gold} />
                <Text style={styles.badgeText}>{CONFIDENCE_LABELS[estimate.confidence] ?? 'Schätzung'}</Text>
              </View>
            </View>
            <View style={nutritionStyles.hDivider} />
            <MacroSummary totals={totals} compact />
          </View>

          <Text style={nutritionStyles.sectionTitle}>Bestandteile</Text>
          {items.map((item, index) => (
            <View key={`${item.name}-${index}`} style={[nutritionStyles.cardSoft, styles.item, !item.selected && styles.itemOff]}>
              <PressableScale onPress={() => toggleItem(index)} activeScale={0.9} hitSlop={s(6)} accessibilityRole="checkbox" accessibilityState={{ checked: item.selected }}>
                <Ionicons name={item.selected ? 'checkbox' : 'square-outline'} size={s(22)} color={N.gold} />
              </PressableScale>
              <View style={styles.flex}>
                <Text style={nutritionStyles.title} numberOfLines={2}>{item.name}</Text>
                <Text style={nutritionStyles.textDim}>
                  {formatInt(item.amount_g)} g · {formatInt(item.kcal)} kcal · {formatInt(item.protein_g)} g Protein
                </Text>
              </View>
              <PressableScale onPress={() => setEditIndex(index)} activeScale={0.9} hitSlop={s(6)} accessibilityLabel="Menge ändern">
                <Ionicons name="create-outline" size={s(20)} color={N.gold} />
              </PressableScale>
            </View>
          ))}

          <Text style={nutritionStyles.inputLabel}>Eintragen in</Text>
          <View style={styles.chips}>
            {MEALS.map((option) => (
              <PressableScale key={option} style={[nutritionStyles.chip, meal === option && nutritionStyles.chipActive]} onPress={() => setMeal(option)} activeScale={0.96}>
                <Text style={[nutritionStyles.chipText, meal === option && nutritionStyles.chipTextActive]}>{MEAL_LABELS[option]}</Text>
              </PressableScale>
            ))}
          </View>

          <PressableScale
            style={[nutritionStyles.primaryButton, (selected.length === 0 || busy) && nutritionStyles.disabled]}
            onPress={save}
            disabled={selected.length === 0 || busy}
            activeScale={0.98}
            haptic="medium"
          >
            {status === 'saving' ? <ActivityIndicator color="#1A1208" /> : <Text style={nutritionStyles.primaryButtonText}>Übernehmen ({formatInt(totals.kcal)} kcal)</Text>}
          </PressableScale>
        </>
      ) : null}

      <Text style={nutritionStyles.hint}>
        Die Werte sind eine KI-Schätzung und können abweichen. Das Foto wird nur zur Auswertung gesendet und nicht gespeichert.
      </Text>

      <InputSheet
        visible={editIndex !== null}
        title="Menge anpassen"
        subtitle={editIndex !== null ? items[editIndex]?.name : null}
        fields={[{ key: 'amount', label: 'Menge', unit: 'g', value: editIndex !== null ? items[editIndex]?.amount_g : null, min: 1, max: 5000 }]}
        submitLabel="Übernehmen"
        onSubmit={saveItemAmount}
        onClose={() => setEditIndex(null)}
      />
    </NutritionScreen>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  center: {
    textAlign: 'center',
    alignItems: 'center',
  },
  settingsLink: {
    marginTop: sv(8),
  },
  photoFrame: {
    height: sv(260),
    borderRadius: s(22),
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: N.goldBorder,
    backgroundColor: N.cardDeep,
  },
  photo: {
    width: '100%',
    height: '100%',
  },
  placeholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: sv(10),
    padding: s(24),
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    gap: sv(10),
    backgroundColor: 'rgba(5,3,8,0.6)',
  },
  buttonRow: {
    flexDirection: 'row',
    gap: s(10),
  },
  dish: {
    color: N.text,
    fontSize: sf(21),
    fontWeight: '800',
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(4),
    borderRadius: s(14),
    borderWidth: 1,
    borderColor: N.gold,
    paddingHorizontal: s(10),
    paddingVertical: sv(3),
  },
  badgeText: {
    color: N.gold,
    fontSize: sf(12.5),
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(12),
  },
  itemOff: {
    opacity: 0.5,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: s(8),
  },
});
