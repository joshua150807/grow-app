# B1 – Lesestatus, „tippt …“ und Online-Status

Stand: 09.12.2026 · Teil des [Community-Redesigns](./redesign-plan.md) · Branch `claude/peaceful-ritchie-yfm0zc`

## Ziel
- Eigene Nachrichten zeigen einen Haken (gesendet) oder zwei goldene Haken (gelesen). Unter der letzten eigenen Nachricht steht „Gelesen“, sobald das Gegenüber sie gelesen hat.
- Im Chat erscheint „…“ (tippt), während das Gegenüber schreibt.
- Im Chat-Kopf steht „Gerade aktiv“ mit grünem Punkt bzw. „Vor 12 Min. aktiv“.
- In den Einstellungen lassen sich Online-Status und Lesebestätigungen abschalten.

## Was es schon gibt
- `conversation_members.last_read_at` / `last_read_message_id` pro Mitglied. Die App meldet das Lesen bereits über `POST /v1/conversations/:id/read`. Für den Lesestatus braucht es deshalb **keine neue Tabelle**, das Backend muss den Stand der anderen nur mitliefern.
- Realtime: `postgres_changes` auf `messages`, nur als Hinweis. Die App lädt immer über das Backend nach, und im offenen Chat läuft alle 20 s ein Abgleich.

## Entscheidungen

| Thema | Entscheidung |
|---|---|
| Lesestatus 1:1 | ✓ = gesendet, ✓✓ gold = gelesen. „Gelesen“ unter der letzten eigenen Nachricht |
| Lesestatus Gruppe | ✓✓ erst, wenn **alle** aktuellen Mitglieder gelesen haben. Kein „Gelesen von …“ in V1 |
| Lesebestätigungen abschaltbar | Ja, wie bei WhatsApp **gegenseitig**: Wer sie abschaltet, sendet keine und sieht keine (in 1:1-Chats). In Gruppen gilt: Mitglieder mit „aus“ zählen als gelesen, sobald sie gelesen haben, verraten aber nichts Einzelnes. Standard: an |
| Online-Status | Server-basiert, kein Realtime-Presence: Die App meldet „ich bin aktiv“ beim Öffnen und dann höchstens alle 60 s, solange sie im Vordergrund ist. „Gerade aktiv“ ≤ 2 Min., „Vor X Min. aktiv“ < 60 Min., „Vor X Std. aktiv“ < 24 Std., danach nichts |
| Wer sieht den Online-Status | Nur, wer mit der Person einen angenommenen Chat hat (1:1-Chat oder gemeinsame Gruppe, keine offene Nachrichtenanfrage), keine Blockierung in beide Richtungen, **und** beide haben den Online-Status an (gegenseitig, wie bei Instagram). Standard: an |
| Wo der grüne Punkt erscheint | Chat-Kopf (1:1) und am Avatar in der Chat-Liste. In Gruppen kein Punkt |
| „tippt …“ | Supabase Realtime **Broadcast** auf einem **privaten** Kanal `conversation:<id>`. Eine RLS-Policy auf `realtime.messages` lässt nur Mitglieder des Chats senden und empfangen. Nichts wird gespeichert. Die App sendet höchstens alle 3 s ein Signal, die Anzeige verschwindet nach 6 s ohne neues Signal oder sobald die Nachricht ankommt |
| „tippt …“ und Einstellungen | Unabhängig vom Online-Status (wie bei Instagram/WhatsApp), nur für Mitglieder des Chats sichtbar, nicht bei offenen Nachrichtenanfragen |
| Live-Aktualisierung „Gelesen“ | Nach erfolgreichem `…/read` sendet die App ein `read`-Signal über denselben privaten Kanal. Die Gegenseite lädt daraufhin den Status über das Backend (Signal = Hinweis, Backend = Wahrheit). Zusätzlich gleicht der bestehende 20-s-Abgleich ab |

## Backend
**Migration** `20261218120000_community_presence.sql` (rein additiv, `begin;`/`commit;`, Rückbau-Skript `docs/community/rollback_community_presence.sql`):
- `community_user_settings (user_id pk → auth.users on delete cascade, show_activity bool default true, read_receipts bool default true, updated_at)`. Eigene Tabelle, `profiles` bleibt unverändert. Die Social-Einstellungen hängen am Social-Schalter, deshalb kommen diese Einstellungen nicht dorthin.
- `community_presence (user_id pk → auth.users on delete cascade, last_active_at timestamptz)`.
- Beide Tabellen: RLS an, **keine** Client-Policies (nur das Backend über Postgres, wie in AGENTS.md beschrieben).
- Policy für privaten Broadcast auf `realtime.messages` (select + insert, `extension = 'broadcast'`, Topic `conversation:<uuid>`, Nutzer ist Mitglied, nicht entfernt). Sie steht in einem `DO`-Block, der nur greift, wenn das Schema `realtime` existiert (lokale Test-DB hat es nicht).

**Endpunkte** (`/v1`, Zod-Validierung, Rate-Limits):
- `POST /v1/community/presence` → setzt `last_active_at = now()` (204). Limit 6/min.
- `GET /v1/community/settings` / `PATCH /v1/community/settings` → `{ show_activity, read_receipts }`.
- `GET /v1/conversations/:id/status` → `{ read_state: { last_read_by_others_at }, peer_activity: { last_active_at } | null }`. Der leichte Abgleich für den offenen Chat. Alle Regeln (Mitgliedschaft, Blockierung, gegenseitige Einstellungen, Gruppe vs. 1:1) prüft das Backend, die App bekommt nur das fertige Ergebnis.
- Zusätzlich, nur additiv: `GET /v1/conversations` liefert pro 1:1-Chat `peer_active_at` (für den grünen Punkt in der Liste). Alte App-Versionen ignorieren das Feld.

## App
- `useConversationStatus(conversationId)`: lädt `…/status` beim Öffnen, bei `read`-Signal und alle 20 s mit dem bestehenden Abgleich.
- `useTypingChannel(conversationId)`: privater Broadcast-Kanal, sendet `typing` gedrosselt aus dem Eingabefeld, empfängt `typing`/`read`.
- `usePresenceHeartbeat()` im Tab-Layout: beim Start, beim Zurückkehren in die App und alle 60 s im Vordergrund.
- MessageBubble: Haken bei eigenen Nachrichten, „Gelesen“ unter der letzten eigenen Nachricht. Chat-Kopf: Status statt @Nutzername, grüner Punkt am Avatar. Chat-Liste: grüner Punkt.
- Einstellungen (Profil → Einstellungen → Privatsphäre, und der Link „Privatsphäre“ unter „Menschen“): Schalter „Online-Status zeigen“ und „Lesebestätigungen“ mit kurzer Erklärung, dass beides gegenseitig gilt.

## Alte Builds (EAS Updates)
- Alle Endpunkte und Felder sind neu. Bestehende Antworten ändern ihr Format nicht.
- Alte Apps senden keinen Heartbeat: Ihre Nutzer erscheinen als „nicht aktiv“ (es wird nichts angezeigt). Sie lesen weiterhin über `…/read`, deshalb funktioniert der Lesestatus auch mit ihnen.
- Alte Apps treten dem privaten Kanal nicht bei: Bei ihnen gibt es kein „tippt …“, sonst ändert sich nichts.

## Datenschutz
- Neu gespeichert wird nur der Zeitpunkt der letzten Aktivität. Er wird bei jeder Aktivität überschrieben (keine Historie) und mit dem Account gelöscht.
- Die Datenschutzerklärung (`features/legal`) bekommt einen Absatz zu Online-Status und Lesebestätigungen, beide abschaltbar.

## Tests
- API: Zod-Schemas, Sichtbarkeitsregeln (gegenseitig, Blockierung, Nachrichtenanfrage, Gruppe), Integrationstests gegen Postgres 16 (`docker-compose.test.yml`), Migration und Rückbau lokal.
- App: Status-Text („Gerade aktiv“ …), Haken-Logik (1:1, Gruppe, Lesebestätigung aus), Drosselung des Tippen-Signals.
- **Manuell im Test-Build mit zwei Accounts:** Haken und „Gelesen“, „tippt …“, Online-Status, beide Schalter, Blockieren. Dazu prüfen, ob in Supabase unter Realtime → Settings private Kanäle erlaubt sind.

## Entschieden (09.12.)
1. Lesebestätigungen abschaltbar, gegenseitig, Standard an: **ja**.
2. Grüner Punkt auch in der Chat-Liste: **ja**.

## Umsetzung (Stand 09.12.)
- Backend: `presenceRepository.ts`, `presenceService.ts`, Route `communityPresence.ts`, `peer_active_at` in `GET /v1/conversations` (Fehler beim Nachschlagen brechen die Liste nicht).
- Lesestand wird auf die nächste Millisekunde aufgerundet, weil Nachrichten Mikrosekunden haben und die App Millisekunden vergleicht.
- Die Realtime-Regel steckt in der Funktion `community_realtime_topic_allowed(topic)` (security definer, liefert nur ja/nein für den eigenen Zugang); die beiden Policies auf `realtime.messages` rufen sie auf.
- App: `utils/chatStatus.js` (Status-Text, Haken, Drosselung), `useConversationStatus`, `useTypingChannel`, `usePresenceHeartbeat`, `TypingIndicator`, `ChatPrivacyCard` (Profil → Einstellungen → Chats).
- Tests: `apps/api/tests/communityPresence.test.ts`, `communityPresence.integration.test.ts` (inkl. Rückbau), `apps/mobile/features/community/utils/chatStatus.test.cjs`.

## Vor dem Ausrollen
1. Migration `20261218120000_community_presence.sql` im Supabase SQL Editor ausführen (vor Backend-Deploy und OTA-Update).
2. Supabase → Realtime → Settings: „Allow public access“ darf an bleiben, private Kanäle müssen erlaubt sein (sonst gibt es nur kein „tippt …“; alles andere läuft).
3. Railway-Logs beim ersten Aufruf auf `community_presence_lookup_failed` prüfen.
