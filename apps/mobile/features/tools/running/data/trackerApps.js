// Tracker-Apps, die Grow öffnen kann. Grow trackt selbst kein GPS: gelaufen wird in der
// gewählten App, die Daten kommen danach über Apple Health / Health Connect zurück.
// Kein canOpenURL: auf iOS bräuchte das LSApplicationQueriesSchemes, auf Android
// Package-Visibility. Stattdessen öffnen wir direkt und fallen auf den Store zurück.

export const TRACKER_APPS = [
  {
    id: 'strava',
    label: 'Strava',
    icon: 'run-fast',
    url: 'strava://',
    iosStoreUrl: 'https://apps.apple.com/app/id426826309',
    androidStoreUrl: 'market://details?id=com.strava',
  },
  {
    id: 'garmin',
    label: 'Garmin Connect',
    icon: 'watch-variant',
    url: null,
    iosStoreUrl: 'https://apps.apple.com/app/id583446403',
    androidStoreUrl: 'market://details?id=com.garmin.android.apps.connectmobile',
  },
  {
    id: 'nike',
    label: 'Nike Run Club',
    icon: 'shoe-sneaker',
    url: null,
    iosStoreUrl: 'https://apps.apple.com/app/id387771637',
    androidStoreUrl: 'market://details?id=com.nike.plusgps',
  },
  {
    id: 'watch',
    label: 'Uhr / andere App',
    icon: 'watch',
    url: null,
    iosStoreUrl: null,
    androidStoreUrl: null,
  },
];

export const DEFAULT_TRACKER_APP_ID = 'strava';

export function getTrackerApp(id) {
  return TRACKER_APPS.find((app) => app.id === id) || TRACKER_APPS.find((app) => app.id === DEFAULT_TRACKER_APP_ID);
}

/** Reihenfolge der URLs, die beim Start probiert werden. */
export function trackerLaunchUrls(app, platform) {
  if (!app) return [];
  const store = platform === 'ios' ? app.iosStoreUrl : platform === 'android' ? app.androidStoreUrl : null;
  return [app.url, store].filter(Boolean);
}

export const HEALTH_CONNECT_STORE_URL = 'market://details?id=com.google.android.apps.healthdata';
