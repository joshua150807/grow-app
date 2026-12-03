export function runErrorMessage(error, providerLabel = 'Health') {
  const code = error?.code;
  switch (code) {
    case 'HEALTH_UNAVAILABLE':
      return `${providerLabel} ist auf diesem Gerät nicht verfügbar.`;
    case 'HEALTH_UPDATE_REQUIRED':
      return 'Health Connect muss aktualisiert werden, bevor Grow deine Läufe lesen kann.';
    case 'RUNS_REQUEST_TIMEOUT':
      return 'Der Server antwortet gerade nicht. Bitte versuche es gleich nochmal.';
    case 'PROFILE_API_SESSION_MISSING':
    case 'PROFILE_API_SESSION_ERROR':
      return 'Deine Anmeldung ist abgelaufen. Bitte melde dich neu an.';
    default:
      break;
  }
  if (error?.status === 429) return 'Zu viele Anfragen. Bitte warte kurz.';
  if (typeof error?.status === 'number' && error.status >= 500) {
    return 'Grow konnte deine Läufe gerade nicht speichern. Bitte versuche es später erneut.';
  }
  return 'Läufe konnten nicht synchronisiert werden. Bitte versuche es erneut.';
}

export function syncResultMessage(result) {
  if (!result) return null;
  if (result.found === 0) return 'Keine neuen Läufe in den letzten 30 Tagen gefunden.';
  if (result.created === 0 && result.updated === 0) return 'Alles aktuell.';
  const parts = [];
  if (result.created > 0) parts.push(result.created === 1 ? '1 neuer Lauf' : `${result.created} neue Läufe`);
  if (result.updated > 0) parts.push(result.updated === 1 ? '1 aktualisiert' : `${result.updated} aktualisiert`);
  return `${parts.join(', ')}.`;
}
