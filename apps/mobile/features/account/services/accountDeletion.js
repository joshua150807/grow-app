import { requestApiV1 } from '../../../services/apiClient';
import { SUPPORT_EMAIL } from '../../../constants/support';

// In-app account deletion (App Store 5.1.1(v)). The backend deletes files, data and the login;
// a store subscription keeps running until the user cancels it in the store.
export const ACCOUNT_DELETION_CONFIRM_WORD = 'LÖSCHEN';

export function isAccountDeletionEnabled() {
  return process.env.EXPO_PUBLIC_ACCOUNT_DELETION_ENABLED === 'true';
}

export function isDeletionConfirmed(input) {
  return typeof input === 'string' && input.trim().toLocaleUpperCase('de-DE') === ACCOUNT_DELETION_CONFIRM_WORD;
}

export async function deleteOwnAccount({ request = requestApiV1 } = {}) {
  const result = await request('/v1/account', { method: 'DELETE', body: { confirmation: 'DELETE' } });
  if (result?.deleted !== true) {
    const error = new Error('Account deletion was not confirmed by the server.');
    error.code = 'ACCOUNT_DELETION_FAILED';
    throw error;
  }
  return true;
}

export function accountDeletionErrorMessage(error) {
  switch (error?.code) {
    case 'API_NETWORK_ERROR':
      return 'Keine Verbindung. Bitte prüfe dein Internet und versuche es erneut.';
    case 'RATE_LIMITED':
      return 'Zu viele Versuche. Bitte warte eine Stunde und versuche es dann erneut.';
    case 'UNAUTHORIZED':
      return 'Deine Sitzung ist abgelaufen. Bitte melde dich neu an und versuche es erneut.';
    case 'NOT_FOUND':
      return `Das Löschen ist gerade nicht verfügbar. Schreib uns an ${SUPPORT_EMAIL}, dann löschen wir dein Konto.`;
    default:
      return 'Dein Konto konnte gerade nicht gelöscht werden. Es wurde nichts entfernt. Bitte versuche es später erneut.';
  }
}
