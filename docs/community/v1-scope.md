# Community V1 – Scope & Entscheidungen

Stand: 30.11.2026 · Branch: `claude/keen-ptolemy-c0pa89` (enthält `release/training-v2-beta`) · Ziel-Branch für den Merge: `release/training-v2-beta` (nicht das veraltete `main`), erst nach Gesamt-QA (T9).

**Test-Build:** EAS-Profil `community-testflight` = alle Flags von `training-v2-internal` (Training V2, Username-Login, Empfehlungen) + Community-Flag + Test-API; ein Test in `scripts/betaBuildConfig.test.cjs` hält beide Profile synchron.

**Vor der Beta:** offene Pflichtpunkte und OTA-Anleitung in [`beta-readiness.md`](./beta-readiness.md).

## Umfang V1
- Freundschaftsanfragen über den Grow-Benutzernamen (Präfix-Suche ab 3 Zeichen, max. 20 Treffer)
- Freundesliste, Anfragen annehmen/ablehnen/zurückziehen, Freund entfernen
- 1:1-Chats (nur zwischen Freunden)
- Gruppenchats: max. 20 Mitglieder, nur eigene Freunde einladbar, Ersteller = Owner (umbenennen, entfernen), jeder kann austreten
- Feed-Videos in Chats teilen
- Chat-Inhalte: nur Text (max. 2000 Zeichen) und geteilte Feed-Videos – keine eigenen Uploads
- Melden & Blockieren (App Store Guideline 1.2), Community-Richtlinien mit Zustimmung vor der ersten Nutzung
- Admin/CEO-Moderationsqueue (Nachricht löschen, Nutzer sperren)
- Live-Nachrichten über Supabase Realtime, Push-Benachrichtigungen über Expo (neuer nativer Build 1.0.9)
- Community-Tab ersetzt den Feedback-Tab; Feedback wandert in die Einstellungen

**V2:** Gruppen-Challenges (z. B. 7 Tage alle Todos erledigt).

## Aufbau (Stand T2)
- **Backend:** `apps/api/src/modules/community/` – `social*` (Freunde, Suche, Blockieren, Richtlinien) in einem Modul, Routen in `routes/v1/communitySocial.ts`. Abweichung vom Plan: ein gemeinsames Modul statt `userSearch`/`friends`/`blocks`, weil alle dieselben Tabellen und Beziehungsregeln teilen.
- **App:** `apps/mobile/features/community/` (screens, hooks, components, services, utils), Routen unter `app/(tabs)/community/*` und `app/user/[userId].jsx`. Ohne `EXPO_PUBLIC_COMMUNITY_ENABLED=true` bleibt alles wie in 1.0.8 (Feedback-Tab sichtbar, Community-Routen leiten auf den Feed um).
- **Live-Nachrichten:** Supabase Realtime (`postgres_changes` auf `messages`, abgesichert über RLS) ist nur ein Hinweis. Die App lädt neue Nachrichten immer über das Backend nach (`after`-Cursor) – nach Reconnect, beim Zurückkehren in die App und alle 20 s als Fallback im offenen Chat.
- **Feed:** Der Teilen-Button erscheint nur mit Flag. Die Änderungen an `VideoOverlay`, `FeedItem` und `VideoFeed` sind rein additiv (neuer optionaler `onShare`-Prop); `VideoFeedStaticLogo.test.cjs` bleibt unverändert grün. Das Onboarding („Speichern und bewerten“) erwähnt Teilen noch nicht – Anpassung in T8.
- **Gruppen:** Änderungen (erstellt, umbenannt, hinzugefügt, entfernt, verlassen) werden als System-Nachricht mit Benutzernamen-Snapshot gespeichert und in der App auf Deutsch formuliert. Wird der Account eines Gruppen-Admins gelöscht, übernimmt per Trigger das am längsten dabei gebliebene Mitglied. Wer wieder hinzugefügt wird, sieht den bisherigen Verlauf (bewusst für V1).
- **Moderation:** Gemeldet werden können Nachrichten (langes Drücken), Profile und Gruppen, optional zusammen mit „auch blockieren“. Meldungen speichern einen Snapshot des Inhalts, damit er auch nach dem Löschen prüfbar bleibt. Admin/CEO (Rolle aus `profiles.role`) bearbeiten die Queue im CEO-Dashboard unter „Meldungen“: ablehnen, erledigt, Nachricht löschen, sperren (1/7/30 Tage oder dauerhaft), Sperre aufheben. Die Moderations-Endpunkte funktionieren auch bei ausgeschaltetem Community-Schalter.
- **Tests lokal:** Integrationstests laufen gegen Postgres 16 auf `127.0.0.1:55432` (siehe `docker-compose.test.yml`).

## Grenzen & Limits
| Was | Limit |
|---|---|
| Gruppengröße | 20 aktive Mitglieder |
| Nachricht | 2000 Zeichen |
| Offene ausgehende Anfragen | 50 (DB-Cap) |
| Nachrichten pro Nutzer | 30/min (API), 60/min (DB-Cap) |
| Nutzersuche | 30/min |
| Video teilen | 10 Ziele pro Aktion, 10/min |
| Richtlinien-Version | `2026-12-v1` |

## Datenbankzugriff im Backend
Alle Community-Schreibzugriffe rufen die `community_*`-Funktionen **direkt über Postgres** auf (`apps/api/src/modules/community/dbFunctions.ts`, benannte Parameter, Namens-Whitelist) – nicht über supabase-js/PostgREST. Grund: Nach dem Einspielen der Migrationen kannte der PostgREST-Schema-Cache die neuen Funktionen nicht (`PGRST202`), das Akzeptieren der Richtlinien schlug fehl. So ist die Community unabhängig vom Schema-Cache (siehe AGENTS.md und `docs/architecture-security-review-notes.md`). Voraussetzung: Die `DATABASE_URL` des Backends nutzt die Rolle, der die Funktionen gehören (Supabase: `postgres`).

## Sicherheitsprinzipien
- Neue Tabellen nur über additive Migrationen in `supabase/migrations` (Freigabe als Ausnahme zu `claude.md`).
- Clients dürfen nur lesen (RLS, u. a. für Realtime). Alle Schreibzugriffe laufen über das Backend mit Service-Role-RPCs (`security definer`, `search_path = ''`, nur `service_role`).
- Geschäftsregeln (Freund-Check, Blockierung, Limits, Sperren) stehen in den RPCs; das Backend validiert Eingaben mit Zod.
- Moderations-Endpoints prüfen `profiles.role`, nicht die JWT-Rolle.
- Feature-Flags: `EXPO_PUBLIC_COMMUNITY_ENABLED` (Client, pro Bundle) und `COMMUNITY_ENABLED` (API, Kill-Switch → 404).

### Rate Limiting (Abweichung vom Plan)
Statt `@fastify/rate-limit` gibt es einen kleinen eigenen Limiter (`apps/api/src/middleware/rateLimit.ts`, `app.rateLimit({ name, max, windowMs })`). Grund: Der Schlüssel muss die verifizierte User-ID sein, die erst nach `requireAuth` feststeht. Das ist mit einem preHandler direkt und ohne neue Abhängigkeit testbar. Der Limiter ist in-memory und pro Instanz; die DB-Caps in den RPCs sind die harte Grenze.

## T0 Preflight – bitte in Supabase (Prod, nur lesend) ausführen
Ergebnisse hier eintragen, bevor T3 (Konversationen) gebaut wird.

```sql
-- 1) Typ der Video-IDs (wird in der Konversations-Migration fest geprüft)
select table_name, column_name, data_type
from information_schema.columns
where table_schema = 'public'
  and ((table_name = 'videos' and column_name = 'id')
    or (table_name = 'video_bookmarks' and column_name = 'video_id'));

-- 2) Benutzernamen, die sich nur in Groß-/Kleinschreibung unterscheiden
select lower(username) as username_lower, count(*)
from public.profiles
group by 1
having count(*) > 1;

-- 3) Gibt es die Realtime-Publication?
select pubname from pg_publication where pubname = 'supabase_realtime';

-- 4) Spalten von profiles (Abgleich mit Test-Stubs)
select column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public' and table_name = 'profiles'
order by ordinal_position;
```

Zusätzlich prüfen: Läuft die API auf Railway mit genau einer Instanz? (Wichtig für den In-Memory-Limiter.)

| Check | Ergebnis |
|---|---|
| `videos.id` Typ | `uuid` (30.11.2026) |
| `video_bookmarks.video_id` Typ | `uuid` |
| Doppelte Usernames (case-insensitive) | keine |
| `supabase_realtime` vorhanden | ja |
| `profiles`-Spalten | id uuid, username text, grow_points int, created_at, updated_at, role text, recovery_email text, bio text, avatar_path text – passt zu den Test-Stubs |
| Railway-Instanzen | ein Service `grow-api` (Standard: 1 Replica) |

## Tickets
| Ticket | Inhalt | Status |
|---|---|---|
| T0 | Preflight & dieses Dokument | fertig |
| T1 | Fundament: Rate Limit, Cursor, Fehlercodes, Kill-Switch, Admin-Check über Profil, `apiClient.js`, Flag, `clientMessageId` | fertig |
| T2 | Richtlinien, Freunde, Suche, Blockieren (Migration, API, Screens, Tab hinter Flag) | fertig |
| T3 | 1:1-Chat + Realtime (Migration, API, Chat-Screen, Chat-Liste, Ungelesen-Badge) | fertig |
| T4 | Videos teilen (Teilen-Button im Feed, Empfänger-Auswahl, Einzelvideo-Ansicht, Video-Vorschau im Chat) | fertig |
| T5 | Gruppen (Migration, API, Gruppe erstellen, Einstellungen, System-Hinweise, Owner-Übergabe bei Account-Löschung) | fertig |
| T6 | Melden & Moderation (Migration, API, Melde-Fenster, Admin-Queue mit Löschen/Sperren/Sperre aufheben) | fertig |
| T7 | Push (Migration, Token-API, Versand für Nachrichten/Anfragen/Meldungen, `expo-notifications`, Version 1.0.9) | iOS funktioniert im Test-Build (06.12.2026) – Android (Firebase/FCM) offen |
| T8 | Community-Tab & Feinschliff | offen |
| T9 | Gesamt-QA & Merge | offen |

## Migrationen einspielen (Prod, ohne Backup-Plan)
Die fünf Community-Migrationen sind rein additiv: neue Tabellen, Funktionen, Policies, ein zusätzlicher Index auf `profiles` und `messages` in der Realtime-Publication. Bestehende Tabellen und Daten werden nicht verändert.
- Im Supabase SQL Editor nacheinander ausführen, jede Datei zwischen `begin;` und `commit;` – schlägt etwas fehl, bleibt nichts halb angelegt.
- Notfall-Rückbau: `docs/community/rollback_community_v1.sql` entfernt alles Neue wieder (inkl. Community-Daten), lokal getestet: bestehende Tabellen/Daten bleiben, Migrationen lassen sich danach erneut einspielen.
- Kontrolle danach: 9 neue Tabellen, 31 Funktionen mit Präfix `community_`, `messages` in `supabase_realtime`.

## Push-Benachrichtigungen (T7) – was noch manuell zu tun ist
Der Code ist fertig. Damit Pushes ankommen, braucht es einmalig:
1. **iOS (APNs):** `eas credentials` → iOS → Push Notifications → von EAS einen APNs-Key erzeugen lassen (oder vorhandenen hochladen).
2. **Android (FCM v1):** In Firebase ein Projekt für `app.joingrow.grow` anlegen, `google-services.json` herunterladen, in `apps/mobile/` ablegen und in `app.json` unter `android.googleServicesFile` eintragen; den FCM-v1-Service-Account-Key per `eas credentials` hochladen. Ohne das funktioniert Push nur auf iOS (die App läuft trotzdem, die Token-Registrierung schlägt auf Android dann leise fehl).
3. **Optional:** In den Expo-Projekteinstellungen „Enhanced Security for Push“ aktivieren und den Access Token als `EXPO_ACCESS_TOKEN` auf Railway setzen.
4. **Neuer nativer Build:** `app.json` steht auf **1.0.10** (1.0.9 ist bereits der Training-V2-Beta-Build; wegen `runtimeVersion: appVersion` braucht der neue native Code eine eigene Version). Test-Build: `eas build --profile community-testflight --platform ios --auto-submit`. OTA-Updates für 1.0.9 erreichen diesen Build nicht und umgekehrt.

**Verhalten:** Kein Permission-Dialog beim App-Start – erst eine eigene Karte in der Community („Benachrichtigungen aktivieren“, 14 Tage Snooze bei „Später“), sobald man Freunde oder Chats hat. Pushes für: neue Nachricht (nicht bei Stummschaltung, Blockierung oder im gerade offenen Chat), Video geteilt, Freundschaftsanfrage, angenommene Anfrage, neue Meldung (nur Admin/CEO, ohne Inhalt). Beim Logout wird der Geräte-Token entfernt. Tippen auf eine Benachrichtigung öffnet den passenden Screen, auch aus dem kalten Start.

## Offene Punkte
- Eindeutiger Index auf `lower(username)` (Preflight: keine Duplikate, also unkritisch) und Angleichen der Username-Regeln (Registrierung erlaubt Punkte, API nicht) – eigenes Ticket nach T0.
- Später (V1.1): Push-Receipts (Zustellbestätigungen von Expo auswerten), Wortfilter, Option „nicht auffindbar“, Realtime-Broadcast bei Skalierung.
