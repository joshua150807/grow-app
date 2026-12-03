// Intent-Actions, mit denen Health Connect Grow öffnet, um die Datenschutzerklärung zu zeigen.
// Google verlangt, dass die App in diesem Fall direkt die Datenschutzerklärung anzeigt.
export const HEALTH_PRIVACY_ACTIONS = [
  'androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE', // bis Android 13
  'android.intent.action.VIEW_PERMISSION_USAGE', // ab Android 14 (activity-alias)
];

export const PRIVACY_ROUTE = '/tools/privacy';

export function isHealthPrivacyAction(action) {
  return typeof action === 'string' && HEALTH_PRIVACY_ACTIONS.includes(action);
}
