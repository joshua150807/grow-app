import { useEffect } from 'react';
import { logger } from '../../lib/logger';
import { Tabs, router, usePathname } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Platform, Pressable, View } from 'react-native';
 
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { COLORS } from '../../constants/colors';
import { s, sv } from '../../constants/layout';

import { isCommunityEnabled } from '../../features/community/communityFlags';
import CommunityTabIcon from '../../features/community/components/ui/CommunityTabIcon';
import { useCommunityInbox } from '../../features/community/hooks/useCommunityInbox';
import { useCurrentUserId } from '../../features/community/hooks/useCurrentUserId';
import { useInboxUnread } from '../../features/community/hooks/useInboxUnread';
import { usePresenceHeartbeat } from '../../features/community/hooks/usePresenceHeartbeat';
import { useCommunityPush } from '../../features/community/push/useCommunityPush';
import { useLetterNotificationRouting } from '../../features/tools/leitfragen/hooks/useLetterNotificationRouting';
import { useWidgetLinkRouting } from '../../hooks/useWidgetLinkRouting';
import { useAgeGate } from '../../features/age/hooks/useAgeGate';
import { refreshSocialAvailability } from '../../features/social/socialAvailability';
import { isDeepWorkSessionRunning } from '../../features/tools/deep-work/services/deepWorkStore';
import { triggerHaptic } from '../../lib/haptics';
import ActiveTrainingPill from '../../features/tools/training-v2/components/ActiveTrainingPill';
import { getActiveTraining, TRAINING_SESSION_PATH } from '../../features/tools/training-v2/services/activeTrainingStore';


const SAMSUNG_LARGE_NAV_INSET_THRESHOLD = 32;
// Community replaces the feedback tab when enabled; feedback stays reachable as a route.
const COMMUNITY_ENABLED = isCommunityEnabled();

function TabIcon({ name, color, size, focused, badge = false, custom = null }) {
  return (
    <View
      style={{
        width: s(44),
        height: s(44),
        justifyContent: 'center',
        alignItems: 'center',
        shadowColor: focused ? COLORS.gold : 'transparent',
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: focused ? 0.9 : 0,
        shadowRadius: focused ? 10 : 0,
        elevation: focused ? 12 : 0,
      }}
    >
      {custom ? custom({ size, color: focused ? COLORS.softGold : color }) : (
        <Ionicons
          name={name}
          size={size}
          color={focused ? COLORS.softGold : color}
        />
      )}
      {badge ? (
        <View
          style={{
            position: 'absolute',
            top: s(7),
            right: s(7),
            width: s(9),
            height: s(9),
            borderRadius: 999,
            backgroundColor: COLORS.gold,
            borderWidth: 1.5,
            borderColor: COLORS.darkTabBar,
          }}
        />
      ) : null}
      {focused && (
        <View
          style={{
            position: 'absolute',
            bottom: 2,
            width: size < 22 ? 4 : 5,
            height: size < 22 ? 4 : 5,
            borderRadius: 999,
            backgroundColor: COLORS.softGold,
            shadowColor: COLORS.softGold,
            shadowOffset: { width: 0, height: 0 },
            shadowOpacity: 1,
            shadowRadius: 6,
          }}
        />
      )}
    </View>
  );
}
 
function CustomTabButton(props) {
  const handlePress = async (event) => {
    try {
      if (await isDeepWorkSessionRunning()) {
        return;
      }
    } catch (error) {
      logger.debug('[Tabs] Deep Work session check failed:', error);
    }

    void triggerHaptic('selection');
    props.onPress?.(event);
  };

  return (
    <Pressable
      {...props}
      onPress={handlePress}
      hitSlop={{ top: 0, bottom: 2, left: 20, right: 20 }}
      style={({ pressed }) => [
        typeof props.style === 'function' ? props.style({ pressed }) : props.style,
        {
          flex: 1,
          justifyContent: 'center',
          alignItems: 'center',
          opacity: pressed ? 0.78 : 1,
          transform: [{ scale: pressed ? 0.94 : 1 }],
        },
      ]}
    />
  );
}
 
export default function TabsLayout() {
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const currentUserId = useCurrentUserId();
  useCommunityInbox({ enabled: COMMUNITY_ENABLED, userId: currentUserId });
  useCommunityPush({ enabled: COMMUNITY_ENABLED, userId: currentUserId });
  // B1: online status ("Gerade aktiv"); the backend decides who may see it.
  usePresenceHeartbeat(COMMUNITY_ENABLED && Boolean(currentUserId));
  useLetterNotificationRouting({ userId: currentUserId });
  // Taps on a Home Screen widget open its screen.
  useWidgetLinkRouting({ userId: currentUserId });
  // Minimum age 16: asks once for the birth date if none is saved (EXPO_PUBLIC_AGE_DECLARATION_ENABLED).
  useAgeGate(currentUserId);
  // Ask once per signed-in user whether the Social-Profil is switched on (API kill switch).
  useEffect(() => {
    if (currentUserId) void refreshSocialAvailability();
  }, [currentUserId]);
  const communityUnread = useInboxUnread();

  const hasLargeAndroidNavigationInset =
    Platform.OS === 'android' && insets.bottom > SAMSUNG_LARGE_NAV_INSET_THRESHOLD;

  // With a 3-button / large Android navigation bar the tab bar sits right above it
  // (as on Samsung) instead of underneath. app.json turns off the light contrast scrim
  // Android draws behind that bar (androidNavigationBar.enforceContrast = false).
  const tabBarBottom = hasLargeAndroidNavigationInset ? insets.bottom : 1;

  return (
    <>
    <Tabs
      screenOptions={{
        headerShown: false,
        animation: 'none',
        tabBarShowLabel: false,
        sceneStyle: { backgroundColor: COLORS.background },
        tabBarActiveTintColor: COLORS.gold,
        tabBarInactiveTintColor: COLORS.goldBorder,
        tabBarStyle: {
          position: 'absolute',
          left: s(16),
          right: s(16),
          bottom: tabBarBottom,
          height: sv(68),
          backgroundColor: COLORS.darkTabBar,
          borderTopWidth: 0,
          borderRadius: s(34),
          paddingTop: sv(10),
          shadowColor: COLORS.black,
          shadowOffset: { width: 0, height: 8 },
          shadowOpacity: 0.35,
          shadowRadius: 16,
          elevation: 16,
        },
        tabBarButton: (props) => <CustomTabButton {...props} />,
      }}
    >
      <Tabs.Screen
        name="mentor"
        options={{
            href: null,
        }}
      />
      <Tabs.Screen
        name="feedback"
        options={COMMUNITY_ENABLED ? { href: null } : {
          tabBarIcon: ({ color, focused }) => (
            <TabIcon name="mail-outline" color={color} size={s(18)} focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="community"
        options={COMMUNITY_ENABLED ? {
          tabBarIcon: ({ color, focused }) => (
            <TabIcon
              name="people-outline"
              color={color}
              size={s(27)}
              focused={focused}
              badge={communityUnread > 0}
              custom={({ size, color: iconColor }) => <CommunityTabIcon size={size} color={iconColor} strokeWidth={1.7} />}
            />
          ),
        } : { href: null }}
      />
      <Tabs.Screen
        name="index"
        options={{
          tabBarIcon: ({ color, focused }) => (
            <TabIcon name="leaf-outline" color={color} size={s(26)} focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="tools"
        listeners={{
          tabPress: (event) => {
            // An open training (e.g. left for the feed during a Satzpause) is shown again
            // instead of resetting the Tools tab, which would close it.
            if (getActiveTraining() && !pathname.startsWith('/tools')) return;

            event.preventDefault();

            if (pathname !== '/tools') {
              router.replace('/tools');
            }
          },
        }}
        options={{
          tabBarIcon: ({ color, focused }) => (
            <TabIcon name="grid-outline" color={color} size={s(26)} focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          // Leaving the tab returns the profile stack (statistics screens) to the profile itself.
          popToTopOnBlur: true,
          tabBarIcon: ({ color, focused }) => (
            <TabIcon name="person-circle-outline" color={color} size={s(26)} focused={focused} />
          ),
        }}
      />
      <Tabs.Screen name="saved-feed" options={{ href: null }} />
    </Tabs>
    <ActiveTrainingPill
      hidden={pathname === TRAINING_SESSION_PATH}
      bottom={tabBarBottom + sv(68) + sv(12)}
    />
    </>
  );
};
