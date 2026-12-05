import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';

import { logger } from '../../../lib/logger';
import { requestApiV1 } from '../../../services/apiClient';
import { getActiveConversationId } from './activeConversation';
import { shouldShowForegroundNotification } from './notificationRoutes';

const TOKEN_STORAGE_KEY = 'community.push.token.v1';
export const PROMPT_DISMISSED_KEY = 'community.push.promptDismissedAt.v1';

let notificationsModule;
let handlerConfigured = false;

/**
 * expo-notifications needs the native module from build 1.0.9+. Loading it lazily keeps
 * the JS safe if it is ever missing; every caller handles null.
 */
export function getNotificationsModule(loader = () => require('expo-notifications')) {
  if (notificationsModule !== undefined) return notificationsModule;
  try {
    notificationsModule = loader() ?? null;
  } catch (error) {
    logger.debug('[Push] expo-notifications unavailable:', error?.message ?? 'UNKNOWN');
    notificationsModule = null;
  }
  return notificationsModule;
}

export function resetNotificationsModuleForTests() {
  notificationsModule = undefined;
  handlerConfigured = false;
}

export async function configureNotificationHandling() {
  const Notifications = getNotificationsModule();
  if (!Notifications || handlerConfigured) return;
  handlerConfigured = true;

  Notifications.setNotificationHandler({
    handleNotification: async (notification) => {
      const show = shouldShowForegroundNotification(notification?.request?.content?.data, getActiveConversationId());
      return {
        shouldShowBanner: show,
        shouldShowList: show,
        shouldPlaySound: show,
        shouldSetBadge: false,
      };
    },
  });

  if (Platform.OS === 'android') {
    const importance = Notifications.AndroidImportance ?? {};
    await Promise.all([
      Notifications.setNotificationChannelAsync('messages', { name: 'Nachrichten', importance: importance.HIGH ?? 4 }),
      Notifications.setNotificationChannelAsync('social', { name: 'Freunde', importance: importance.DEFAULT ?? 3 }),
      Notifications.setNotificationChannelAsync('moderation', { name: 'Moderation', importance: importance.HIGH ?? 4 }),
    ]).catch((error) => logger.debug('[Push] Channel setup failed:', error?.message ?? 'UNKNOWN'));
  }
}

export async function getPushPermissionStatus() {
  const Notifications = getNotificationsModule();
  if (!Notifications) return 'unavailable';
  try {
    const { status } = await Notifications.getPermissionsAsync();
    return status ?? 'undetermined';
  } catch {
    return 'unavailable';
  }
}

export async function requestPushPermission() {
  const Notifications = getNotificationsModule();
  if (!Notifications) return 'unavailable';
  try {
    const { status } = await Notifications.requestPermissionsAsync();
    return status ?? 'denied';
  } catch {
    return 'unavailable';
  }
}

/** Registers this device's Expo push token with the backend (only when permission is granted). */
export async function registerPushToken() {
  const Notifications = getNotificationsModule();
  if (!Notifications) return null;
  if ((await getPushPermissionStatus()) !== 'granted') return null;

  const projectId = Constants?.expoConfig?.extra?.eas?.projectId ?? Constants?.easConfig?.projectId;
  if (!projectId) {
    logger.debug('[Push] Missing EAS projectId');
    return null;
  }

  try {
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    if (typeof token !== 'string' || !token) return null;

    await requestApiV1('/v1/push-tokens', {
      method: 'POST',
      body: {
        token,
        platform: Platform.OS === 'android' ? 'android' : 'ios',
        app_version: Constants?.expoConfig?.version ?? undefined,
      },
    }, () => null);
    await AsyncStorage.setItem(TOKEN_STORAGE_KEY, token).catch(() => {});
    return token;
  } catch (error) {
    // Android without FCM credentials or offline: try again next app start.
    logger.debug('[Push] Token registration failed:', error?.code ?? error?.message ?? 'UNKNOWN');
    return null;
  }
}

/** Removes this device's token before logout so the next user of the device gets no pushes. */
export async function unregisterPushToken() {
  let token = null;
  try {
    token = await AsyncStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    token = null;
  }
  if (!token) return;

  try {
    await requestApiV1('/v1/push-tokens', { method: 'DELETE', body: { token } }, () => null);
  } catch (error) {
    logger.debug('[Push] Token unregister failed:', error?.code ?? 'UNKNOWN');
  } finally {
    await AsyncStorage.removeItem(TOKEN_STORAGE_KEY).catch(() => {});
  }
}

export async function getPromptDismissedAt() {
  try {
    return Number(await AsyncStorage.getItem(PROMPT_DISMISSED_KEY)) || null;
  } catch {
    return null;
  }
}

export async function dismissPushPrompt(now = Date.now()) {
  await AsyncStorage.setItem(PROMPT_DISMISSED_KEY, String(now)).catch(() => {});
}
