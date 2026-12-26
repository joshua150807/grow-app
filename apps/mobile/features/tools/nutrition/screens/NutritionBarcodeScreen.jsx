import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';

import { s, sf, sv } from '../../../../constants/layout';
import PressableScale from '../components/NutritionPressable';
import { loadCamera } from '../../../social/utils/nativeCapabilities';
import FoodAmountSheet from '../components/FoodAmountSheet';
import GlowCard from '../components/NutritionFrame';
import NutritionScreen from '../components/NutritionScreen';
import { ErrorBanner, FoodThumb, MacroIcon } from '../components/NutritionParts';
import { useFoodAdder } from '../hooks/useFoodAdder';
import { errorCode, lookupBarcode, nutritionErrorMessage } from '../services/nutritionApi';
import { N, nutritionStyles } from '../styles/nutritionStyles';
import { isMeal } from '../utils/nutritionMeals';
import { foodImage } from '../utils/nutritionImages';
import { formatDecimal, formatInt, isDayKey, MEAL_LABELS, toDayKey } from '../utils/nutritionFormat';

const BARCODE_TYPES = ['ean13', 'ean8', 'upc_a', 'upc_e'];

function Stat({ macro, value, label }) {
  return (
    <View style={styles.stat}>
      <MacroIcon macro={macro} size={20} />
      <Text style={styles.statValue}>{value}</Text>
      <Text style={nutritionStyles.textDim}>{label}</Text>
    </View>
  );
}

export default function NutritionBarcodeScreen() {
  const params = useLocalSearchParams();
  const day = isDayKey(params.day) ? params.day : toDayKey();
  const meal = isMeal(params.meal) ? params.meal : 'breakfast';
  const camera = loadCamera();
  const CameraView = camera?.CameraView;
  const [permission, setPermission] = useState('checking');
  const [torch, setTorch] = useState(false);
  const [status, setStatus] = useState('scanning'); // scanning | loading | found | missing | error
  const [food, setFood] = useState(null);
  const [code, setCode] = useState(null);
  const [error, setError] = useState(null);
  const [manualCode, setManualCode] = useState('');
  const lockRef = useRef(false);
  const adder = useFoodAdder(day, { onAdded: () => router.back() });

  useEffect(() => {
    let active = true;
    (async () => {
      if (!camera?.getCameraPermissionsAsync) {
        setPermission('unavailable');
        return;
      }
      try {
        let result = await camera.getCameraPermissionsAsync();
        if (!result.granted && result.canAskAgain !== false) result = await camera.requestCameraPermissionsAsync();
        if (active) setPermission(result.granted ? 'granted' : 'denied');
      } catch {
        if (active) setPermission('unavailable');
      }
    })();
    return () => {
      active = false;
    };
  }, [camera]);

  const lookup = useCallback(async (value) => {
    setCode(value);
    setStatus('loading');
    setError(null);
    try {
      const result = await lookupBarcode(value);
      setFood(result.food);
      setStatus('found');
    } catch (lookupError) {
      if (errorCode(lookupError) === 'NUTRITION_FOOD_NOT_FOUND') {
        setStatus('missing');
      } else {
        setError(nutritionErrorMessage(lookupError, 'Der Barcode konnte nicht geprüft werden.'));
        setStatus('error');
      }
    }
  }, []);

  const onScanned = useCallback(({ data }) => {
    const value = String(data ?? '').replace(/\D/g, '');
    if (lockRef.current || !/^[0-9]{6,14}$/.test(value)) return;
    lockRef.current = true;
    lookup(value);
  }, [lookup]);

  const scanAgain = () => {
    lockRef.current = false;
    setFood(null);
    setCode(null);
    setError(null);
    setStatus('scanning');
  };

  const submitManual = () => {
    const value = manualCode.replace(/\D/g, '');
    if (!/^[0-9]{6,14}$/.test(value)) {
      setError('Ein Barcode hat 8 bis 14 Ziffern.');
      return;
    }
    lockRef.current = true;
    lookup(value);
  };

  const cameraReady = permission === 'granted' && CameraView;

  return (
    <NutritionScreen
      title="Barcode scannen"
      subtitle="Lebensmittel schnell erfassen und direkt in dein Tagebuch übernehmen."
      icon="barcode-scan"
      iconFamily="mci"
      centered
      actions={cameraReady ? [{ icon: torch ? 'flash' : 'flash-outline', label: torch ? 'Licht aus' : 'Licht an', onPress: () => setTorch((value) => !value) }] : []}
    >
      <View style={styles.cameraFrame}>
        {cameraReady ? (
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            enableTorch={torch}
            barcodeScannerSettings={{ barcodeTypes: BARCODE_TYPES }}
            onBarcodeScanned={status === 'scanning' ? onScanned : undefined}
          />
        ) : (
          <View style={styles.cameraFallback}>
            {permission === 'checking' ? <ActivityIndicator color={N.gold} /> : (
              <>
                <Ionicons name="camera-outline" size={s(34)} color={N.gold} />
                <Text style={[nutritionStyles.text, styles.center]}>
                  {permission === 'denied'
                    ? 'Grow braucht Zugriff auf die Kamera, um Barcodes zu lesen.'
                    : 'Die Kamera ist in dieser App-Version nicht verfügbar. Gib den Barcode unten ein.'}
                </Text>
                {permission === 'denied' ? (
                  <PressableScale frame="pill" frameRadius={22} style={nutritionStyles.secondaryButton} onPress={() => Linking.openSettings()} activeScale={0.97}>
                    <Text style={nutritionStyles.secondaryButtonText}>Einstellungen öffnen</Text>
                  </PressableScale>
                ) : null}
              </>
            )}
          </View>
        )}
        <View style={styles.reticle} pointerEvents="none">
          <View style={[styles.corner, styles.cornerTL]} />
          <View style={[styles.corner, styles.cornerTR]} />
          <View style={[styles.corner, styles.cornerBL]} />
          <View style={[styles.corner, styles.cornerBR]} />
          {cameraReady && status === 'scanning' ? <View style={styles.scanLine} /> : null}
        </View>
      </View>

      <View style={[nutritionStyles.row, styles.hintRow]}>
        <MaterialCommunityIcons name="barcode" size={s(22)} color={N.gold} />
        <Text style={nutritionStyles.text}>Barcode innerhalb des Rahmens platzieren</Text>
      </View>

      {!cameraReady && permission !== 'checking' ? (
        <View style={styles.manualRow}>
          <TextInput
            style={[nutritionStyles.input, styles.flex]}
            value={manualCode}
            onChangeText={setManualCode}
            keyboardType="number-pad"
            placeholder="Barcode-Nummer"
            placeholderTextColor={N.textDim}
            maxLength={14}
          />
          <PressableScale frame="pill" frameRadius={22} style={nutritionStyles.secondaryButton} onPress={submitManual} activeScale={0.97}>
            <Text style={nutritionStyles.secondaryButtonText}>Suchen</Text>
          </PressableScale>
        </View>
      ) : null}

      {status === 'loading' ? (
        <GlowCard style={styles.resultCenter}>
          <ActivityIndicator color={N.gold} />
          <Text style={nutritionStyles.text}>Barcode {code} wird gesucht …</Text>
        </GlowCard>
      ) : null}

      {status === 'found' && food ? (
        <GlowCard galaxy style={styles.result}>
          <View style={styles.resultHead}>
            <FoodThumb source={foodImage(food)} size={96} />
            <View style={styles.flex}>
              <Text style={styles.foodName} numberOfLines={2}>{food.name}</Text>
              <Text style={nutritionStyles.textDim}>{food.brand ? `${food.brand} · ` : ''}100 g</Text>
              <View style={styles.badge}>
                <Ionicons name="checkmark" size={s(14)} color={N.gold} />
                <Text style={styles.badgeText}>Erkannt</Text>
              </View>
            </View>
          </View>
          <View style={styles.stats}>
            <Stat macro="kcal" value={formatInt(food.kcal_100g)} label="kcal" />
            <View style={nutritionStyles.divider} />
            <Stat macro="protein" value={`${formatDecimal(food.protein_100g, { keepZero: false })} g`} label="Protein" />
            <View style={nutritionStyles.divider} />
            <Stat macro="carbs" value={`${formatDecimal(food.carbs_100g, { keepZero: false })} g`} label="KH" />
            <View style={nutritionStyles.divider} />
            <Stat macro="fat" value={`${formatDecimal(food.fat_100g, { keepZero: false })} g`} label="Fett" />
          </View>
          <PressableScale frame="button" frameRadius={26} style={nutritionStyles.primaryButton} onPress={() => adder.open(food)} activeScale={0.98} haptic="medium">
            <Text style={nutritionStyles.primaryButtonText}>+ Hinzufügen</Text>
          </PressableScale>
          <PressableScale onPress={scanAgain} activeScale={0.97}>
            <Text style={[nutritionStyles.sectionAction, styles.center]}>Anderes Produkt scannen</Text>
          </PressableScale>
          {food.source === 'off' ? <Text style={nutritionStyles.hint}>Daten von Open Food Facts (ODbL).</Text> : null}
        </GlowCard>
      ) : null}

      {status === 'missing' ? (
        <GlowCard style={styles.resultCenter}>
          <Ionicons name="help-circle-outline" size={s(30)} color={N.gold} />
          <Text style={nutritionStyles.title}>Produkt nicht gefunden</Text>
          <Text style={[nutritionStyles.text, styles.center]}>
            Barcode {code} ist noch nicht bekannt. Leg das Produkt einmal mit den Werten von der Packung an – beim nächsten Scan erkennt Grow es.
          </Text>
          <PressableScale
            frame="button"
            frameRadius={26}
            style={nutritionStyles.primaryButton}
            onPress={() => router.replace({ pathname: '/tools/nutrition/manual', params: { day, meal, barcode: code } })}
            activeScale={0.98}
          >
            <Text style={nutritionStyles.primaryButtonText}>Produkt anlegen</Text>
          </PressableScale>
          <PressableScale onPress={scanAgain} activeScale={0.97}>
            <Text style={nutritionStyles.sectionAction}>Erneut scannen</Text>
          </PressableScale>
        </GlowCard>
      ) : null}

      <ErrorBanner message={error} onRetry={status === 'error' ? scanAgain : null} />
      <Text style={nutritionStyles.hint}>Wird eingetragen in: {MEAL_LABELS[meal]}</Text>

      <FoodAmountSheet food={adder.food} meal={meal} onSubmit={adder.submit} onClose={adder.close} />
    </NutritionScreen>
  );
}

const CORNER = s(34);

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  center: {
    textAlign: 'center',
  },
  cameraFrame: {
    height: sv(300),
    borderRadius: s(22),
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: N.goldBorder,
    backgroundColor: '#0B0710',
  },
  cameraFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: sv(10),
    padding: s(24),
  },
  reticle: {
    position: 'absolute',
    top: '18%',
    bottom: '18%',
    left: '14%',
    right: '14%',
    justifyContent: 'center',
  },
  corner: {
    position: 'absolute',
    width: CORNER,
    height: CORNER,
    borderColor: '#FFDFA0',
    shadowColor: '#F0A24A',
    shadowOpacity: 0.9,
    shadowRadius: s(7),
    shadowOffset: { width: 0, height: 0 },
  },
  cornerTL: { top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: s(14) },
  cornerTR: { top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: s(14) },
  cornerBL: { bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: s(14) },
  cornerBR: { bottom: 0, right: 0, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: s(14) },
  scanLine: {
    height: 2,
    backgroundColor: N.goldBright,
    shadowColor: N.goldBright,
    shadowOpacity: 0.9,
    shadowRadius: s(8),
    shadowOffset: { width: 0, height: 0 },
  },
  hintRow: {
    justifyContent: 'center',
    gap: s(8),
  },
  manualRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(10),
  },
  result: {
    gap: sv(14),
  },
  resultHead: {
    flexDirection: 'row',
    gap: s(14),
    alignItems: 'center',
  },
  resultCenter: {
    alignItems: 'center',
    gap: sv(10),
  },
  foodName: {
    color: N.text,
    fontSize: sf(22),
    fontWeight: '800',
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: s(4),
    marginTop: sv(6),
    borderRadius: s(14),
    borderWidth: 1,
    borderColor: N.gold,
    paddingHorizontal: s(10),
    paddingVertical: sv(3),
  },
  badgeText: {
    color: N.gold,
    fontSize: sf(13),
  },
  stats: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  stat: {
    flex: 1,
    alignItems: 'center',
    gap: sv(2),
  },
  statValue: {
    color: N.text,
    fontSize: sf(16),
    fontWeight: '700',
  },
});
