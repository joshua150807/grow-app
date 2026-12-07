// Kleiner globaler Event-Kanal für Grow-Points-Ereignisse (Toast + Profil-Kontostand neu laden).
// Bewusst ohne Abhängigkeiten, damit Services ihn ohne React nutzen können.

const listeners = new Set();

/**
 * @param {{ points?: number, label?: string, hint?: string, silent?: boolean }} event
 *   points > 0: „+N Grow Points“ anzeigen. hint: Hinweis ohne Punkte (z. B. „ausführlicher antworten“).
 *   silent: keine Anzeige, nur Kontostand aktualisieren (z. B. wenn der Screen selbst schon „+1“ zeigt).
 */
export function emitGrowPointsEvent(event) {
  if (!event || typeof event !== 'object') return;
  for (const listener of [...listeners]) {
    try {
      listener(event);
    } catch {
      // Ein fehlerhafter Listener darf andere nicht blockieren.
    }
  }
}

export function subscribeGrowPointsEvents(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Emittiert für eine Backend-Antwort `{ awarded, points, hint }` das passende Ereignis. */
export function emitGrowPointsAward(award, { label, silent = false } = {}) {
  if (!award || typeof award !== 'object') return;
  if (award.awarded && Number(award.points) > 0) {
    emitGrowPointsEvent({ points: Number(award.points), label, silent });
    return;
  }
  if (typeof award.hint === 'string' && award.hint.trim()) {
    emitGrowPointsEvent({ hint: award.hint.trim(), silent });
  }
}

/**
 * Für Aktionen, deren Antwort keine Punkte enthält (Training, Deep Work, Bewertungen): bittet den
 * globalen Toast, im Wallet nach einer frischen Vergabe zu dieser Referenz zu schauen.
 * Bewusst nur ein Ereignis, damit diese Module keine Netzwerk-Abhängigkeiten bekommen.
 */
export function requestGrowPointsCheck({ refType, refId, label } = {}) {
  if (!refType || refId === null || refId === undefined || refId === '') return;
  emitGrowPointsEvent({ check: { refType, refId: String(refId), label: label ?? null }, silent: true });
}
