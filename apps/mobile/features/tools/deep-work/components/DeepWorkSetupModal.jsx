import { useState } from 'react';
import {
  Modal,
  View,
  Text,
  Pressable,
  TextInput,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
} from 'react-native';

import { COLORS } from '../../../../constants/colors';
import { styles } from '../styles/deepWorkStyles';
import {
  HOURS,
  MINUTES,
  EXAMPLE_CATEGORIES,
  DEFAULT_SESSION_MINUTES,
} from '../utils/deepWorkUtils';
import { PickerColumn } from './PickerColumn';
import DeepWorkAppBlockSection from './DeepWorkAppBlockSection';

export default function DeepWorkSetupModal({
  visible,
  closeSetup,
  inputTask,
  setInputTask,
  selCategory,
  setSelCategory,
  customCategory,
  setCustomCategory,
  setSelHours,
  setSelMinutes,
  canStart,
  isStarting = false,
  startSession,
}) {
  const [sheetScrollEnabled, setSheetScrollEnabled] = useState(true);

  const disableSheetScroll = () => setSheetScrollEnabled(false);
  const enableSheetScroll = () => setSheetScrollEnabled(true);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={closeSetup}
    >
      <KeyboardAvoidingView
        style={styles.modalRoot}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 10 : 0}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={closeSetup} />

        <View style={styles.sheet}>
          <ScrollView
            scrollEnabled={sheetScrollEnabled}
            contentContainerStyle={styles.sheetScrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Neue Session</Text>

            <Text style={styles.label}>AUFGABE</Text>
            <TextInput
              style={styles.input}
              placeholder="Was willst du erreichen?"
              placeholderTextColor={COLORS.textDim}
              value={inputTask}
              onChangeText={setInputTask}
              returnKeyType="done"
            />

            <Text style={styles.label}>DAUER</Text>
            <View style={styles.pickerContainer}>
              <PickerColumn
                data={HOURS}
                initialIndex={0}
                onChange={setSelHours}
                onInteractionStart={disableSheetScroll}
                onInteractionEnd={enableSheetScroll}
              />
              <Text style={styles.pickerSeparator}>h</Text>
              <PickerColumn
                data={MINUTES}
                initialIndex={DEFAULT_SESSION_MINUTES}
                onChange={setSelMinutes}
                onInteractionStart={disableSheetScroll}
                onInteractionEnd={enableSheetScroll}
              />
              <Text style={styles.pickerSeparator}>min</Text>
            </View>

            <Text style={styles.label}>KATEGORIE</Text>
            <View style={styles.chipRow}>
              {EXAMPLE_CATEGORIES.map((cat) => (
                <Pressable
                  key={cat}
                  style={({ pressed }) => [
                    styles.chip,
                    selCategory === cat && !customCategory && styles.chipActive,
                    pressed && styles.chipPressed,
                  ]}
                  onPress={() => {
                    setSelCategory(cat);
                    setCustomCategory('');
                  }}
                >
                  <Text
                    style={[
                      styles.chipText,
                      selCategory === cat &&
                        !customCategory &&
                        styles.chipTextActive,
                    ]}
                  >
                    {cat.toUpperCase()}
                  </Text>
                </Pressable>
              ))}
            </View>

            <TextInput
              style={styles.input}
              placeholder="Eigene Kategorie (optional)"
              placeholderTextColor={COLORS.textDim}
              value={customCategory}
              onChangeText={(text) => {
                setCustomCategory(text);
                if (text) setSelCategory('');
              }}
              returnKeyType="done"
            />

            <DeepWorkAppBlockSection visible={visible} />

            <View style={styles.modalButtons}>
              <Pressable
                style={({ pressed }) => [
                  styles.cancelBtn,
                  pressed && styles.secondaryButtonPressed,
                ]}
                onPress={closeSetup}
                disabled={isStarting}
              >
                <Text style={styles.cancelBtnText}>Abbrechen</Text>
              </Pressable>

              <Pressable
                style={({ pressed }) => [
                  styles.confirmBtn,
                  (!canStart || isStarting) && styles.confirmBtnDisabled,
                  pressed && canStart && !isStarting && styles.primaryButtonPressed,
                ]}
                onPress={startSession}
                disabled={!canStart || isStarting}
              >
                <Text style={styles.confirmBtnText}>Starten</Text>
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}