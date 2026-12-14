export function runErrorMessage(error, providerLabel = 'Health') {
  const code = error?.code;
  switch (code) {
    case 'HEALTH_UNAVAILABLE':
      return `${providerLabel} ist auf diesem Gerät nicht verfügbar.`;
    case 'HEALTH_UPDATE_REQUIRED':
      return 'Health Connect muss aktualisiert werden, bevor Grow deine Läufe lesen kann.';
    case 'HEALTH_APP_UPDATE_REQUIRED':
      return 'Für den automatischen Import brauchst du die neueste Version von Grow.';
    case 'RUNS_REQUEST_TIMEOUT':
      return 'Der Server antwortet gerade nicht. Bitte versuche es gleich nochmal.';
    case 'PROFILE_API_NETWORK_ERROR':
      return 'Keine Verbindung zum Server. Prüfe deine Internetverbindung.';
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

export function assignErrorMessage(error) {
  switch (error?.code) {
    case 'RUN_ALREADY_ASSIGNED':
      return 'Dieser Lauf ist schon für eine andere Einheit eingetragen.';
    case 'TRAINING_DAY_NOT_FOUND':
      return 'Dieser Trainingstag existiert nicht mehr. Bitte öffne deinen Trainingsplan neu.';
    case 'TRAINING_DAY_NOT_RUN':
    case 'TRAINING_UNIT_NOT_RUN':
      return 'Läufe können nur für Lauf-Einheiten eingetragen werden.';
    case 'TRAINING_UNIT_NOT_FOUND':
      return 'Diese Einheit gibt es in deinem Plan nicht mehr. Bitte öffne „Mein Training“ neu.';
    case 'RUN_NOT_FOUND':
      return 'Dieser Lauf wurde nicht gefunden.';
    default:
      return runErrorMessage(error).replace('Läufe konnten nicht synchronisiert werden', 'Der Lauf konnte nicht eingetragen werden');
  }
}

/** Läufe, die für eine geplante Einheit in Frage kommen: noch frei und nicht älter als ein paar Tage. */
export const ASSIGN_CANDIDATE_DAYS = 3;
export function assignCandidates(runs, now = Date.now(), days = ASSIGN_CANDIDATE_DAYS) {
  const earliest = now - days * 24 * 60 * 60 * 1000;
  return (runs || []).filter((run) => (
    !run.trainingSessionId && !run.trainingSessionV2Id && Date.parse(run.startedAt) >= earliest
  ));
}
