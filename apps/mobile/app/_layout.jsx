import {
  useEffect,
  useState,
  createContext,
  useContext,
  useCallback,
  useMemo,
  useRef,
} from 'react';
import { AppState, Dimensions, Image, Platform, View } from 'react-native';
import { Stack, ThemeProvider, router } from 'expo-router';

import HealthPrivacyIntentHandler from '../features/legal/components/HealthPrivacyIntentHandler';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import * as SplashScreen from 'expo-splash-screen';
import * as Linking from 'expo-linking';

import {
  supabase,
  supabaseHealthUrl,
  supabasePublicHeaders,
} from '../services/supabaseClient';
import { readStoredSession } from '../services/offlineSession';
import {
  reportNetworkFailure,
  startConnectivityMonitoring,
  subscribeConnectivity,
} from '../lib/offline/connectivity';
import { isNetworkError } from '../lib/offline/networkErrors';
import {
  activatePreloadedToolOwner,
  flushPreloadedToolPersistence,
  getActivePreloadedToolOwner,
  getPreloadedToolData,
  purgePersistedToolCache,
  setPreloadedToolData,
} from '../lib/preloadedTools';
import OfflineBanner from '../components/system/OfflineBanner';
import GrowPointsToast from '../features/gamification/components/GrowPointsToast';
import { COLORS } from '../constants/colors';
import { loadProfileData } from '../features/profile/services/profiles';
import {
  mergeConfirmedProfile,
  StartupProfileContext,
} from '../features/profile/context/ProfileContext';
import { OnboardingProvider } from '../features/onboarding/context/OnboardingContext';
import OnboardingLayer from '../features/onboarding/components/OnboardingLayer';
import AvatarPreviewHost from '../features/social/components/AvatarPreviewHost';
import RootErrorBoundary from '../components/system/RootErrorBoundary';
import { preloadRatingIconAssets } from '../constants/ratingAssets';
import { logger } from '../lib/logger';
import { initSentry, setSentryUser } from '../lib/sentry';
import { claimLegacyDeepWorkData } from '../features/tools/deep-work/services/deepWorkStore';
import { isDeepWorkSyncEnabled } from '../features/tools/deep-work/services/deepWorkSyncConfig';
import { triggerDeepWorkSyncForCurrentUser } from '../features/tools/deep-work/services/deepWorkSyncWorker';
import { releaseStaleAppBlock, stopAppBlock } from '../features/tools/deep-work/services/deepWorkAppBlock';
import { triggerTrainingSessionSyncForCurrentUser } from '../features/tools/training/services/trainingSessionSync';
import { triggerTrainingV2SessionSyncForCurrentUser } from '../features/tools/training-v2/services/trainingV2SessionSync';
import { ToolUsageTracker } from '../features/tools/analytics/hooks/useToolUsageTracking';
import { syncPlannerCalendar } from '../features/tools/daily-planner/services/calendarSync';
import { useHomeWidgetsSync } from '../hooks/useHomeWidgetsSync';
import { GROW_NAVIGATION_THEME } from '../lib/navigationTheme';

const SWIPE_BACK_GESTURE_DISTANCE = Math.round(Dimensions.get('window').width / 3);

// Crash reporting starts before anything else renders (no-op in dev and in builds without Sentry).
initSentry();

// Offline gespeicherte Trainings (altes Training + Training V2) hochladen.
function syncOfflineTrainings(context) {
  triggerTrainingSessionSyncForCurrentUser().catch((error) => {
    logger.debug(`[TrainingSync] ${context} sync failed:`, error?.code ?? 'UNKNOWN');
  });
  triggerTrainingV2SessionSyncForCurrentUser().catch((error) => {
    logger.debug(`[TrainingV2Sync] ${context} sync failed:`, error?.code ?? 'UNKNOWN');
  });
}

SplashScreen.preventAutoHideAsync().catch(() => {});

const AuthContext = createContext(null);
const STARTUP_LOGO = require('../assets/images/grow-loading.png');
const STARTUP_PROFILE_CACHE_KEY = 'startupProfile';
const STARTUP_SESSION_TIMEOUT_MS = 3_500;

function getAuthParamsFromUrl(url) {
  if (!url) return null;

  const queryString = url.includes('?') ? url.split('?')[1]?.split('#')[0] : '';
  const hashString = url.includes('#') ? url.split('#')[1] : '';
  const combined = [queryString, hashString].filter(Boolean).join('&');

  if (!combined) return null;

  const params = new URLSearchParams(combined);
  const accessToken = params.get('access_token');
  const refreshToken = params.get('refresh_token');
  const code = params.get('code');
  const type = params.get('type');
  const error = params.get('error');
  const errorDescription = params.get('error_description');

  if (error) {
    return {
      error,
      errorDescription,
      type,
    };
  }

  if (code) {
    return {
      code,
      type,
    };
  }

  if (!accessToken || !refreshToken) return null;

  return {
    accessToken,
    refreshToken,
    type,
  };
}

export function useAuth() {
  return useContext(AuthContext);
}

export default function RootLayout() {
  const [session, setSession] = useState(undefined);
  const [startupProfile, setStartupProfile] = useState(null);
  const [startupProfileLoading, setStartupProfileLoading] = useState(false);
  const [startupProfileError, setStartupProfileError] = useState(null);
  const activeSessionUserIdRef = useRef(null);

  useEffect(() => {
    let handledInitialUrl = false;

    async function openResetPasswordScreen() {
      // Einen Tick warten, damit der Router beim Kaltstart sicher bereit ist.
      setTimeout(() => {
        router.replace('/reset-password');
      }, 0);
    }

    async function handleRecoveryUrl(url) {
      const authParams = getAuthParamsFromUrl(url);

      if (!authParams) return false;

      if (authParams.error) {
        logger.debug('Recovery-Link enthält einen Fehler:', {
          error: authParams.error,
          description: authParams.errorDescription,
        });
        return true;
      }

      try {
        if (authParams.code) {
          const { error } = await supabase.auth.exchangeCodeForSession(authParams.code);

          if (error) {
            logger.debug('Recovery-Code konnte nicht verarbeitet werden:', error);
            return true;
          }

          await openResetPasswordScreen();
          return true;
        }

        if (authParams.accessToken && authParams.refreshToken) {
          const { error } = await supabase.auth.setSession({
            access_token: authParams.accessToken,
            refresh_token: authParams.refreshToken,
          });

          if (error) {
            logger.debug('Recovery-Link konnte nicht verarbeitet werden:', error);
            return true;
          }

          if (authParams.type === 'recovery') {
            await openResetPasswordScreen();
          }

          return true;
        }
      } catch (err) {
        logger.debug('Recovery-Link Fehler:', err);
        return true;
      }

      return false;
    }

    Linking.getInitialURL()
      .then(async (url) => {
        if (url) {
          handledInitialUrl = await handleRecoveryUrl(url);
        }
      })
      .catch((err) => {
        logger.debug('Initialer Link konnte nicht gelesen werden:', err);
      });

    const subscription = Linking.addEventListener('url', ({ url }) => {
      handleRecoveryUrl(url);
    });

    const {
      data: { subscription: authSubscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY' && !handledInitialUrl) {
        openResetPasswordScreen();
      }
    });

    return () => {
      subscription?.remove?.();
      authSubscription?.unsubscribe?.();
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    let applySequence = 0;

    // Der Tool-Cache des Nutzers wird geladen, bevor die Session gesetzt wird,
    // damit Tool-Screens sofort (auch offline) den letzten Stand sehen.
    async function applySession(nextSession) {
      const sequence = ++applySequence;
      const nextUserId = nextSession?.user?.id ?? null;
      activeSessionUserIdRef.current = nextUserId;
      setSentryUser(nextUserId);
      await activatePreloadedToolOwner(nextUserId);
      if (mounted && sequence === applySequence) {
        setSession(nextSession ?? null);
      }
    }

    // Nur die Session-Prüfung darf das native Startsymbol kurz halten.
    //
    // Offline mit abgelaufenem Access Token versucht Supabase den Refresh bis
    // zu ~30 s erneut. Damit der Start nicht so lange hängt, wird nach
    // STARTUP_SESSION_TIMEOUT_MS mit der lokal gespeicherten Session gestartet.
    // Supabase behält die Session bei Netzwerkfehlern und erneuert sie, sobald
    // das Netz zurück ist (TOKEN_REFRESHED → applySession).
    let startupSettled = false;
    let startedWithStoredSession = false;

    async function startWithStoredSession({ offline }) {
      const storedSession = await readStoredSession();
      if (!storedSession || startupSettled || startedWithStoredSession) return false;
      startedWithStoredSession = true;
      if (offline) reportNetworkFailure();
      await applySession(storedSession);
      return true;
    }

    const startupTimeoutId = setTimeout(() => {
      startWithStoredSession({ offline: false }).catch(() => {});
    }, STARTUP_SESSION_TIMEOUT_MS);

    supabase.auth
      .getSession()
      .then(async ({ data, error }) => {
        const nextSession = data?.session ?? null;

        if (!nextSession && error && isNetworkError(error)) {
          if (startedWithStoredSession) return;
          const started = await startWithStoredSession({ offline: true });
          if (started) return;
        }

        startupSettled = true;
        await applySession(nextSession);
      })
      .catch((err) => {
        logger.debug('Session konnte beim Start nicht geladen werden:', err);
        if (startedWithStoredSession) return;
        startupSettled = true;
        applySession(null).catch(() => {});
      })
      .finally(() => {
        clearTimeout(startupTimeoutId);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, newSession) => {
      // Offline liefert INITIAL_SESSION bei abgelaufenem Token null, obwohl die
      // Session noch gespeichert ist. Das entscheidet der getSession-Pfad oben.
      if (event === 'INITIAL_SESSION' && !newSession) return;

      if (event === 'SIGNED_OUT') {
        const previousOwnerId = getActivePreloadedToolOwner();
        stopAppBlock().catch(() => {});
        applySession(null)
          .then(() => purgePersistedToolCache(previousOwnerId))
          .catch(() => {});
        return;
      }

      applySession(newSession ?? null).catch(() => {});
    });

    return () => {
      mounted = false;
      clearTimeout(startupTimeoutId);
      subscription?.unsubscribe?.();
    };
  }, []);

  useEffect(() => {
    const stopMonitoring = startConnectivityMonitoring({
      appState: AppState,
      fetchImpl: (...args) => fetch(...args),
      healthUrl: supabaseHealthUrl,
      headers: supabasePublicHeaders,
    });

    let wasOffline = false;
    const unsubscribe = subscribeConnectivity(({ isOffline }) => {
      const cameOnline = wasOffline && !isOffline;
      wasOffline = isOffline;
      if (!cameOnline) return;

      // Netz ist zurück: Token ggf. sofort erneuern (statt auf den nächsten
      // Auto-Refresh-Tick zu warten) und ausstehende Syncs anstoßen.
      supabase.auth.getSession().catch(() => {});
      syncOfflineTrainings('Reconnect');
      if (isDeepWorkSyncEnabled()) {
        triggerDeepWorkSyncForCurrentUser().catch((error) => {
          logger.debug('[DeepWorkSync] Reconnect sync failed:', error?.code ?? 'UNKNOWN');
        });
      }
    });

    const appStateSubscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'background' || nextState === 'inactive') {
        flushPreloadedToolPersistence();
      }
      if (nextState === 'active') {
        syncOfflineTrainings('Foreground');
      }
    });

    return () => {
      stopMonitoring();
      unsubscribe();
      appStateSubscription?.remove?.();
    };
  }, []);

  useEffect(() => {
    if (session === undefined) return;

    // Sobald die Session bekannt ist, darf der Feed rendern.
    // Profil/Tool-Daten laufen danach im Hintergrund.
    SplashScreen.hideAsync().catch(() => {});
  }, [session]);

  useEffect(() => {
    const userId = session?.user?.id;
    if (!isDeepWorkSyncEnabled() || !userId) return;

    claimLegacyDeepWorkData(userId)
      .then(() => triggerDeepWorkSyncForCurrentUser())
      .catch((error) => {
        logger.debug('[DeepWorkSync] Bootstrap failed:', error?.code ?? 'UNKNOWN');
      });
  }, [session?.user?.id, session?.access_token]);

  // Tagesplaner und Gerätekalender abgleichen (nur wenn der Nutzer sie verbunden hat).
  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId) return undefined;
    void syncPlannerCalendar(userId);
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') void syncPlannerCalendar(userId);
    });
    return () => subscription?.remove?.();
  }, [session?.user?.id]);

  // Deep Work: Apps freigeben, falls eine Sperre ihre Session überlebt hat.
  useEffect(() => {
    releaseStaleAppBlock().catch(() => {});
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') releaseStaleAppBlock().catch(() => {});
    });
    return () => subscription?.remove?.();
  }, []);

  // Home-Screen-Widgets (iOS): Daten des eingeloggten Nutzers, beim Abmelden geleert.
  useHomeWidgetsSync(session === undefined ? undefined : session?.user?.id ?? null);

  // Offline geloggte Trainingseinheiten nach dem Start hochladen.
  useEffect(() => {
    if (!session?.user?.id) return;
    syncOfflineTrainings('Startup');
  }, [session?.user?.id]);

  useEffect(() => {
    if (!isDeepWorkSyncEnabled()) return undefined;
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active') return;
      triggerDeepWorkSyncForCurrentUser().catch((error) => {
        logger.debug('[DeepWorkSync] AppState sync failed:', error?.code ?? 'UNKNOWN');
      });
    });
    return () => subscription?.remove?.();
  }, []);

  useEffect(() => {
    if (session === undefined) return;

    preloadRatingIconAssets().catch((err) => {
      logger.debug('Rating-Icons konnten beim Start nicht vorgeladen werden:', err);
    });
  }, [session]);

  const reloadStartupProfile = useCallback(async () => {
    if (!session?.user?.id) {
      setStartupProfile(null);
      setStartupProfileError(null);
      return null;
    }

    setStartupProfileLoading(true);
    setStartupProfileError(null);

    try {
      const profile = await loadProfileData(session.user.id);
      setStartupProfile(profile);

      return profile;
    } catch (err) {
      logger.error('Profil konnte nicht neu geladen werden:', err);
      setStartupProfileError(err);
      throw err;
    } finally {
      setStartupProfileLoading(false);
    }
  }, [session?.user?.id]);

  const applyStartupProfile = useCallback((profileOrPatch) => {
    const expectedUserId = activeSessionUserIdRef.current;
    if (!expectedUserId) return;

    setStartupProfile((currentProfile) => (
      mergeConfirmedProfile(currentProfile, profileOrPatch, expectedUserId)
    ));
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function loadProfileInBackground() {
      try {
        if (!session?.user?.id) {
          setStartupProfile(null);
          setStartupProfileError(null);
          return;
        }

        const cachedProfile = getPreloadedToolData(STARTUP_PROFILE_CACHE_KEY);
        if (cachedProfile?.id && cachedProfile.id === session.user.id) {
          setStartupProfile((currentProfile) => (
            currentProfile?.id === session.user.id ? currentProfile : cachedProfile
          ));
        }

        setStartupProfileLoading(true);
        setStartupProfileError(null);
        const profile = await loadProfileData(session.user.id);

        if (!cancelled) {
          setStartupProfile(profile);
        }
      } catch (err) {
        const cachedProfile = getPreloadedToolData(STARTUP_PROFILE_CACHE_KEY);
        const canUseCachedProfile = isNetworkError(err)
          && cachedProfile?.id
          && cachedProfile.id === session?.user?.id;

        if (canUseCachedProfile) {
          // Offline: gecachtes Profil anzeigen statt Fehlerzustand.
          logger.debug('Profil offline: zeige gespeicherten Stand.');
        } else {
          logger.error('Profil konnte im Hintergrund nicht geladen werden:', err);
          if (!cancelled) {
            setStartupProfileError(err);
          }
        }
      } finally {
        if (!cancelled) {
          setStartupProfileLoading(false);
        }
      }
    }

    if (session !== undefined) {
      loadProfileInBackground();
    }

    return () => {
      cancelled = true;
    };
  }, [session]);

  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId || !startupProfile?.id || startupProfile.id !== userId) return;
    if (getActivePreloadedToolOwner() !== userId) return;
    setPreloadedToolData(STARTUP_PROFILE_CACHE_KEY, startupProfile);
  }, [startupProfile, session?.user?.id]);

  const startupProfileValue = useMemo(
    () => ({
      profile: startupProfile,
      loading: startupProfileLoading,
      error: startupProfileError,
      reloadProfile: reloadStartupProfile,
      applyProfile: applyStartupProfile,
    }),
    [
      startupProfile,
      startupProfileLoading,
      startupProfileError,
      reloadStartupProfile,
      applyStartupProfile,
    ]
  );


  // Nur die Session-Prüfung zeigt noch kurz das Grow-Symbol.
  // Feed, Profil, Tool-Bilder und Tool-Daten blockieren den Appstart nicht.
  if (session === undefined) {
    return (
      <GestureHandlerRootView style={{ flex: 1, backgroundColor: COLORS.background }}>
        <View
          style={{
            flex: 1,
            backgroundColor: COLORS.background,
            justifyContent: 'center',
            alignItems: 'center',
          }}
        >
          <Image
            source={STARTUP_LOGO}
            style={{
              width: 120,
              height: 120,
              resizeMode: 'contain',
            }}
          />
        </View>
      </GestureHandlerRootView>
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: COLORS.background }}>
      <AuthContext.Provider value={session}>
        <StartupProfileContext.Provider value={startupProfileValue}>
          <OnboardingProvider isAuthenticated={Boolean(session?.user?.id)}>
            <RootErrorBoundary>
              <ToolUsageTracker enabled={Boolean(session?.user?.id)} />
              <ThemeProvider value={GROW_NAVIGATION_THEME}>
              <Stack
                screenOptions={{
                  headerShown: false,
                  contentStyle: { backgroundColor: COLORS.background },
                  // Pushed screens (Profile anderer Nutzer, Chats, Social, Admin, Einstellungen)
                  // slide in like the tab stacks so the iOS swipe-back works everywhere.
                  animation: Platform.OS === 'ios' ? 'ios_from_right' : 'slide_from_right',
                  gestureEnabled: true,
                  fullScreenGestureEnabled: false,
                  gestureResponseDistance: SWIPE_BACK_GESTURE_DISTANCE,
                }}
              >
                {/* Start, Login und Tabs wechseln weiterhin ohne Animation. */}
                <Stack.Screen name="index" options={{ animation: 'none', gestureEnabled: false }} />
                <Stack.Screen name="(auth)" options={{ animation: 'none', gestureEnabled: false }} />
                <Stack.Screen name="(tabs)" options={{ animation: 'none', gestureEnabled: false }} />
              </Stack>
              </ThemeProvider>
              <OnboardingLayer />
              <OfflineBanner />
              <AvatarPreviewHost />
              <GrowPointsToast />
              <HealthPrivacyIntentHandler />
            </RootErrorBoundary>
          </OnboardingProvider>
        </StartupProfileContext.Provider>
      </AuthContext.Provider>
    </GestureHandlerRootView>
  );
}
