import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { s, sf, sv } from '../../../../constants/layout';
import PressableScale from './NutritionPressable';
import { N, nutritionStyles } from '../styles/nutritionStyles';
import { parseNumber } from '../utils/nutritionFormat';

/**
 * Bottom-Sheet mit einem oder mehreren Eingabefeldern.
 * fields: [{ key, label, unit?, value?, keyboard?: 'numeric' | 'text', placeholder?, min?, max?, optional? }]
 * onSubmit bekommt { key: Zahl|Text|null } und darf ein Promise liefern; gibt es eine Fehlermeldung
 * (String) zurück, bleibt das Sheet offen und zeigt sie an.
 */
export default function InputSheet({ visible, title, subtitle, fields, submitLabel = 'Speichern', onSubmit, onClose, children }) {
  const [values, setValues] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setValues(Object.fromEntries(fields.map((field) => [
      field.key,
      field.value === null || field.value === undefined ? '' : String(field.value).replace('.', field.keyboard === 'text' ? '.' : ','),
    ])));
    setError(null);
    setBusy(false);
    // Nur beim Öffnen vorbelegen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const submit = async () => {
    const result = {};
    for (const field of fields) {
      const raw = values[field.key] ?? '';
      if (field.keyboard === 'text') {
        const text = raw.trim();
        if (!text && !field.optional) {
          setError(`Bitte gib ${field.label} ein.`);
          return;
        }
        result[field.key] = text || null;
        continue;
      }
      const number = parseNumber(raw);
      if (number === null) {
        if (field.optional) {
          result[field.key] = null;
          continue;
        }
        setError(`Bitte gib ${field.label} als Zahl ein.`);
        return;
      }
      if ((field.min !== undefined && number < field.min) || (field.max !== undefined && number > field.max)) {
        setError(`${field.label}: erlaubt sind ${field.min ?? 0} bis ${field.max}${field.unit ? ` ${field.unit}` : ''}.`);
        return;
      }
      result[field.key] = number;
    }
    setBusy(true);
    const message = await onSubmit(result);
    setBusy(false);
    if (typeof message === 'string') setError(message);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <Pressable style={nutritionStyles.modalBackdrop} onPress={onClose}>
          <Pressable style={nutritionStyles.sheet} onPress={() => {}}>
            <Text style={nutritionStyles.title}>{title}</Text>
            {subtitle ? <Text style={nutritionStyles.textDim}>{subtitle}</Text> : null}
            {children}
            {fields.map((field, index) => (
              <View key={field.key}>
                <Text style={nutritionStyles.inputLabel}>{field.label}{field.optional ? ' (optional)' : ''}</Text>
                <View style={styles.inputRow}>
                  <TextInput
                    style={[nutritionStyles.input, styles.input]}
                    value={values[field.key] ?? ''}
                    onChangeText={(text) => setValues((current) => ({ ...current, [field.key]: text }))}
                    keyboardType={field.keyboard === 'text' ? 'default' : 'decimal-pad'}
                    placeholder={field.placeholder}
                    placeholderTextColor={N.textDim}
                    autoFocus={index === 0}
                    maxLength={field.keyboard === 'text' ? 160 : 8}
                    returnKeyType="done"
                    onSubmitEditing={index === fields.length - 1 ? submit : undefined}
                  />
                  {field.unit ? <Text style={styles.unit}>{field.unit}</Text> : null}
                </View>
              </View>
            ))}
            {error ? <Text style={nutritionStyles.errorText}>{error}</Text> : null}
            <PressableScale
              frame="button"
              frameRadius={26}
              onPress={submit}
              disabled={busy}
              style={[nutritionStyles.primaryButton, busy && nutritionStyles.disabled]}
              activeScale={0.98}
              haptic="medium"
            >
              <Text style={nutritionStyles.primaryButtonText}>{busy ? 'Speichert …' : submitLabel}</Text>
            </PressableScale>
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(10),
  },
  input: {
    flex: 1,
  },
  unit: {
    color: N.textSoft,
    fontSize: sf(15),
    minWidth: s(34),
    marginRight: s(4),
    paddingVertical: sv(4),
  },
});
