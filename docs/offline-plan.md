# Offline-Plan Grow (vor Public Release)

Stand: 2026-12-03

## Ziel

Grow soll ohne Netz nicht kaputt wirken. Konkret:

- Die App startet offline, auch wenn das Access Token abgelaufen ist (kein Rauswurf auf den Login).
- Ein Offline-Hinweis zeigt, dass gerade der zuletzt gespeicherte Stand angezeigt wird.
- **Alle Tools sind offline lesbar** (letzter synchronisierter Stand pro Nutzer).
- **Training ist offline auch schreibbar**: Trainingseinheiten können offline geloggt werden und werden später synchronisiert.
- Alles andere (Feed, Mentor, Upload, Creator, Ratings, Grow Points, Admin, Auth) bleibt online-only mit sauberer Fehlermeldung.

## Grundsatzentscheidungen

| Entscheidung | Begründung |
|---|---|
| **Keine neue native Dependency** (kein NetInfo) | `runtimeVersion.policy = appVersion`: Ein natives Modul würde OTA-Updates auf bestehende 1.0.x-Builds crashen lassen. Erkennung erfolgt rein in JS (fehlgeschlagene Requests + Health-Probe). |
| **Ein zentraler, persistenter Cache** statt Cache pro Tool | Fast alle Tools nutzen schon `lib/preloadedTools.js` als In-Memory-Cache. Wird dieser pro Nutzer in AsyncStorage persistiert, bekommen alle Tools den Offline-Lesestand ohne Umbau. |
| Cache ist **strikt pro userId** getrennt | Datenschutz und Korrektheit. Beim Abmelden wird der Cache des Nutzers gelöscht. Behebt nebenbei, dass ungescopte Keys (`todos`, `notes`, …) bisher im Speicher einen Nutzerwechsel überlebt haben. |
| Offline-Schreiben **nur für Training-Sessions** | Größter Nutzen (Gym ohne Netz), klar abgegrenzt, einzelner Datensatz pro Vorgang. Planbearbeitung bleibt online-only (mehrere Tabellen, Server-IDs). |
| Training-Sync zunächst über den bestehenden Supabase-Pfad (RLS) | Kein neuer Backend-Deploy vor Release nötig. Folgeticket: `/v1/training/sessions` im Backend (siehe unten). |
| Idempotenz über **clientseitige UUID** als Session-ID | Ein erneuter Versuch nach Netzabbruch erzeugt keine Duplikate (`23505` → Session existiert schon). |

## Tickets

### OFF-1 – Offline-Fundament *(umgesetzt)*

- `lib/offline/networkErrors.js`: einheitliche Erkennung von Netzwerkfehlern (fetch, PostgREST, Auth, Profile-API).
- `lib/offline/connectivity.js`: Online/Offline-Zustand, rein JS. Wird durch einen zentralen `trackedFetch` im Supabase-Client und in der Profile-API gespeist. Ist die App offline, prüft eine Health-Probe (Supabase `/auth/v1/health`) mit Backoff, ob das Netz zurück ist, außerdem bei App-Fokus.
- `components/system/OfflineBanner.jsx`: globaler Hinweis „Offline · Zuletzt gespeicherter Stand“.
- Offline-Start: Schlägt `getSession()` wegen Netzwerkfehler fehl (abgelaufenes Token, Refresh nicht möglich), wird die lokal gespeicherte Session verwendet. Weil Supabase den Refresh offline bis zu ~30 s erneut versucht, startet die App spätestens nach 3,5 s mit der gespeicherten Session. Supabase erneuert das Token automatisch, sobald das Netz zurück ist (`TOKEN_REFRESHED`). Ein widerrufener Refresh-Token führt dann regulär zum `SIGNED_OUT`.
- `services/authUser.js`: `getCurrentUserId()` fällt bei Netzwerkfehlern auf die lokal gespeicherte Session zurück, damit nutzergebundene Caches offline auffindbar bleiben. RLS bleibt die Sicherheitsgrenze, offline erreicht ohnehin kein Request die DB.
- `lib/preloadedTools.js`: persistent pro Nutzer (`grow.toolCache.v1:<userId>:<key>`, ein Eintrag pro Key wegen des 2-MB-Limits pro Eintrag unter Android). Wird vor dem Rendern geladen und beim Abmelden gelöscht.
- Startup-Profil wird gecacht und offline angezeigt.
- Logout offline: Entfernt die Session lokal (`signOut` braucht auch mit `scope: 'local'` Netz). Der Refresh-Token bleibt serverseitig gültig, bis er abläuft.

### OFF-2 – Alle Tools offline lesbar *(umgesetzt)*

- `lib/offline/offlineGuard.js`: `assertOnline()` in allen schreibenden Tool-Services, `blockIfOffline()` vor optimistischen Updates (sonst springt der Haken kurz um, weil Requests offline wegen des Supabase-Refresh-Retries bis zu ~30 s hängen). Blockierte Änderungen zeigt der Offline-Hinweis kurz als „Offline · Änderungen gerade nicht möglich“.
- Laden scheitert offline und es gibt gespeicherte Daten → die Daten bleiben stehen, keine Fehlerkarte. Ohne gespeicherte Daten erscheint der Hinweis, das Tool einmal mit Internet zu öffnen.
- Umgesetzt für Todo, Affirmationen, Journal, Notes (Editor offline schreibgeschützt), Goals, Training (Plan, Verlauf, Session-Details), Habits, Habit-Sammlungen (+ Detail aus der gespeicherten Liste), Daily Planner (Tage und Monate persistiert), Tools-Übersicht (Streak), Profil-Statistiken und gespeicherte Videos (nur die Liste, Abspielen braucht Netz). Leitfragen war schon local-first.
- Hooks mit eigenem `onAuthStateChange` ignorieren `INITIAL_SESSION` ohne Session (offline mit abgelaufenem Token).
- `getCurrentUserId()` liest bei bekannter Offline-Lage direkt die gespeicherte Session (kein 30-s-Warten).
- Flüchtige `:pending`-Keys werden nie persistiert.

Behobene Datenschutz-Fehler (bestanden schon vor dem Offline-Umbau):
- `trainingPlanStorage` speicherte den Trainingsplan ohne Nutzer-ID und zeigte ihn bei Ladefehlern an, auch einem anderen Account auf demselben Gerät. Der Speicher wird jetzt nur noch aufgeräumt; der Plan liegt im Tool-Cache pro Nutzer.
- Leitfragen schrieb die Antworten zusätzlich in einen globalen Key und las ihn als Fallback. Der globale Key wird jetzt entfernt. Restrisiko: Noch nicht synchronisierte Antworten, die nur im globalen Key lagen, gehen verloren.

### OFF-3 – Training offline (lesen + Sessions loggen) ✅ umgesetzt

- Plan und Verlauf offline lesbar (über OFF-1/OFF-2).
- Session loggen offline: lokale Queue pro Nutzer (Muster wie `deepWorkSyncWorker`): Client-UUID, `performed_at` vom Gerät, Retry mit Backoff, Auth-/Owner-Prüfung, terminal vs. retry.
- Sync: Insert mit explizitem `id` und `performed_at`. Bei `23505` prüfen, ob die Übungen vollständig sind, und sie sonst nachtragen.
- Ausstehende Sessions erscheinen im Verlauf mit Status „Wird synchronisiert“.
- Trainingsplan bearbeiten bleibt online-only (Hinweis im UI).
- **Vorab prüfen (DB)** – Abfragen in `docs/sql/offline-training-checks.sql`: `training_sessions.id` akzeptiert eine explizite UUID, `performed_at` ist beim Insert setzbar, und die RLS-Insert-Policy prüft `user_id = auth.uid()`. Die Training-Tabellen sind nicht in `supabase/migrations` versioniert. Deshalb im Supabase-Dashboard verifizieren und eine Migration nachziehen.
- DB-Check bestätigt (Abfrage 5): Insert-Recht auf `id` und `performed_at` vorhanden.

**Umsetzung:**
- `features/tools/training/services/trainingSessionQueue.js`: Queue pro Nutzer in AsyncStorage (`grow.training.sessionQueue.v1:<userId>`, max. 200 Einträge). Wird beim Logout bewusst **nicht** gelöscht, damit offline geloggte Trainings nicht verloren gehen.
- `trainingSessionSync.js`: `saveTrainingSessionOfflineFirst` (online direkt, offline/Netzabbruch → Queue), `runTrainingSessionSync` (Backoff 5 s bis 15 min, max. 12 Versuche; Fehler werden in retry/auth/terminal eingeteilt; Nutzerprüfung pro Eintrag). Ausgelöst bei Reconnect, App-Fokus, Login und beim Öffnen des Verlaufs.
- `trainingSessionService.createTrainingSession`: idempotent über Client-UUID. Ist die Session schon vorhanden (Vorab-Check oder `23505`), werden fehlende Übungen ergänzt statt dupliziert.
- Verlauf und Detailansicht zeigen ausstehende Einheiten mit „Wartet auf Upload“ bzw. „Upload fehlgeschlagen“. Ausstehende Einheiten lassen sich auch offline lokal löschen.
- Tests: `trainingSessionSync.test.cjs`, `trainingSessionIdempotency.test.cjs`.

**Bekannte Restpunkte:**
- Terminal fehlgeschlagene Einträge (z. B. Trainingstag inzwischen gelöscht) bleiben lokal, bis der Nutzer sie löscht.
- Ein geplanter Retry hat keinen eigenen Timer, er läuft beim nächsten Fokus, Reconnect oder Öffnen des Verlaufs.
- Bei Offline-Logout bleibt der Refresh-Token serverseitig gültig, bis er abläuft.

### OFF-5 – Training V2 offline ✅ umgesetzt

Im Community-Build ist Training V2 aktiv (`EXPO_PUBLIC_TRAINING_V2_ENABLED=true`). OFF-3 deckt nur das alte Training ab, deshalb gibt es dieses eigene Ticket.

**Lesen:** Alle GET-Antworten der Training-API werden pro Nutzer gespeichert und kommen ohne Netz aus dem Cache: Pläne, Plan-Details, Übungsnamen, Verlauf, Statistik, Rekorde, Fortschritt, Vorlagen und Hinweise zum letzten Mal.
- Umgesetzt zentral in `requestTrainingV2` (`trainingV2Api.js`).
- Der Cache läuft über `preloadedTools`, wird also persistiert und beim Abmelden gelöscht.
- Maximal 80 Antworten, die ältesten werden verworfen.

**Training offline starten:** Der Plan und die Übungsnamen kommen aus dem Cache. Voraussetzung ist, dass „Mein Training“ vorher einmal online geöffnet wurde. Die Besitzerprüfung für Entwürfe nutzt offline bzw. bei gescheitertem Token-Refresh die gespeicherte Session (`requireTrainingV2SessionOwner`).

**Training offline abschließen:**
- Scheitert das Speichern mit einem Netzfehler, wandert der gesperrte Snapshot als fertiger API-Payload in die Outbox (`grow.trainingV2.sessionOutbox.v1:<userId>`), und der Entwurf wird geleert. Es erscheint der Hinweis „Training offline gespeichert“.
- Der Payload bleibt unverändert: gleicher `idempotencyKey`, gleiche Zeitstempel. Der Server erkennt eine Wiederholung und legt nichts doppelt an.
- Schlägt das Schreiben in die Outbox fehl, bleibt der gesperrte Entwurf erhalten.

**Upload:** `trainingV2SessionSync.js` läuft bei Reconnect, App-Fokus, Login und beim Öffnen von „Mein Training“ bzw. dem Verlauf. Prüfung des Nutzers pro Eintrag, `expectedOwnerId` beim Request. Fehler werden so behandelt:
- Netzfehler: Abbruch ohne Wartezeit, zählt nicht gegen das Versuchslimit.
- 5xx oder unlesbare Antwort: erneuter Versuch mit Backoff.
- 400, 404, 409: „Upload fehlgeschlagen“, die Einheit bleibt lokal, bis der Nutzer sie löscht.
- 401: Abbruch, der Eintrag bleibt unverändert.

**Anzeige:** In „Mein Training“ und im Verlauf stehen ausstehende Einheiten mit „Wartet auf Upload“ bzw. „Upload fehlgeschlagen“, inklusive Löschen.

**Andere Schreibzugriffe** (Plan bearbeiten, aktivieren, Wochenziel, Vorlagen speichern) sind offline blockiert, der Banner zeigt „Änderungen gerade nicht möglich“.

**Gemeinsame Basis:** `lib/offline/createOwnerQueue.js`, eine Warteschlange pro Nutzer, die OFF-3 und OFF-5 teilen. Dabei mitbehoben in OFF-3: Ein Netzfehler beim Upload plant keine Wartezeit mehr ein, sonst wäre der Eintrag beim Reconnect übersprungen worden.

**Tests:**
- `trainingV2Offline.test.cjs`: Lese-Cache, Offline-Blockade, Token-Refresh, Owner-Prüfung, Outbox, Sync.
- Ergänzt: `trainingV2SessionDraftStorage.test.cjs`, `trainingV2ReleaseFixes.test.cjs`.
- Die Training-V2-Ladehilfen (`testing/offlineTestStubs.cjs`) setzen standardmäßig einen neutralen Offline-Stub ein.
- Browser-Durchlauf mit Web-Export und Mock-API: Plan online laden, offline neu öffnen, Training starten und abschließen; die Karte „Wartet auf Upload“ erscheint. Nach der Rückkehr des Netzes wird automatisch mit demselben `idempotencyKey` hochgeladen, und die Karte verschwindet.

**Bekannte Restpunkte:**
- Offline gespeicherte Einheiten zählen erst nach dem Upload für Statistik, Wochenziel und den nächsten Zyklus-Tag.
- Ohne vorheriges Online-Öffnen von „Mein Training“ lässt sich offline kein Training starten, weil Plan bzw. Übungsnamen fehlen.
- Nach längerer Offline-Zeit kann es bis zu ca. 30 s dauern, bis die App die Rückkehr des Netzes bemerkt. Spätestens beim nächsten App-Fokus.

### OFF-4 – QA und Release-Check

Manuelle Testmatrix (Flugmodus) auf iOS und Android, siehe unten. Dazu gehört ein Release-Build mit erhöhter App-Version, falls andere Tickets native Änderungen bringen.

### Nach dem Release (nicht Teil dieses Plans)

- `/v1/training/sessions` im Backend (Zod, Ownership, Idempotenz über `client_session_id`), dann Sync-Worker umstellen.
- Offline-Schreiben für weitere Tools nach demselben Muster.
- Video-Downloads: bewusst nicht vorgesehen.

## Testanleitung (manuell)

1. Eingeloggt, alle Tools einmal online öffnen.
2. Flugmodus an, App komplett schließen, **> 1 Stunde warten** (oder die Gerätezeit vorstellen) und neu öffnen. Erwartung: kein Login-Screen, der Offline-Hinweis erscheint, die Tools zeigen den letzten Stand.
3. Flugmodus aus. Erwartung: Der Hinweis verschwindet innerhalb von ca. 5–30 s bzw. beim nächsten App-Fokus, und die Daten aktualisieren sich.
4. Abmelden, mit einem anderen Account anmelden. Erwartung: keine Daten des vorherigen Nutzers sichtbar.
5. Offline abmelden. Erwartung: Der Login-Screen erscheint, und nach dem erneuten Anmelden ist der Cache leer.
6. (OFF-3) Offline eine Trainingseinheit loggen, App schließen, online öffnen. Erwartung: Die Einheit erscheint genau einmal in Supabase.
7. (OFF-5, Community-Build) „Mein Training“ online öffnen, Flugmodus an, App neu starten, Training starten und abschließen. Erwartung: Hinweis „offline gespeichert“, Karte „Wartet auf Upload“. Flugmodus aus. Erwartung: Die Karte verschwindet, und das Training steht genau einmal im Verlauf.
