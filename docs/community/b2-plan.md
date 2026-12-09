# B2 – Antworten, Reaktionen, Bearbeiten, Weiterleiten, Anpinnen, Für mich löschen

Stand: 09.12.2026 · Teil des [Community-Redesigns](./redesign-plan.md) · Branch `claude/peaceful-ritchie-yfm0zc`

## Ziel
Das Halten-Menü einer Nachricht bekommt alle Aktionen aus dem Referenzbild „Nachricht halten“:
- Reaktionsleiste oben im Menü, Reaktionen klein unter der Blase
- **Antworten** mit Zitat der Originalnachricht
- **Bearbeiten** eigener Textnachrichten, danach „Bearbeitet“ an der Nachricht
- **Weiterleiten** an andere Chats, danach „Weitergeleitet“ an der Nachricht
- **Anpinnen** als Leiste oben im Chat
- **Für mich löschen** (das bestehende „Zurückrufen“ für alle bleibt)

Dazu kommt die dritte Benachrichtigungsstufe **„Erwähnungen“** in Gruppen (Alle · Erwähnungen · Aus), die in R4 zurückgestellt wurde.

## Was es schon gibt
- `messages` mit `deleted_at` (Zurückrufen für alle über `community_delete_message`), `client_message_id` für Idempotenz, Arten `text`, `video_share`, `post_share`, `story_reply`, `system`.
- Clients dürfen Nachrichten nur lesen (Realtime-Hinweis). Schreiben läuft über Funktionen und das Backend.
- Halten-Menü (`MessageActionSheet`) mit Kopieren, Zurückrufen und Melden. Push über `communityNotifier`, Stummschalten über `conversation_members.muted_until`.
- Aus B1: privater Broadcast-Kanal pro Chat und 20-s-Abgleich.

## Entscheidungen (Vorschlag)

| Thema | Vorschlag |
|---|---|
| Reaktionen | Leiste ❤️ 😂 😮 😢 🔥 👍 + „+“ für alle Emojis. **Eine Reaktion pro Person und Nachricht.** Nochmal tippen nimmt sie zurück, ein anderes Emoji ersetzt sie. Unter der Blase steht eine kleine Pille mit Emojis und Anzahl, Tippen öffnet die Liste „Wer hat reagiert“. Doppeltippen auf eine Nachricht = ❤️. Keine Reaktionen auf System- und gelöschte Nachrichten |
| Antworten | Zitat über der Antwort: Name und Textanfang bzw. „Seed“ / „Beitrag“ / „Moment“. Tippen springt zur Originalnachricht, wenn sie geladen ist. Ist das Original gelöscht: „Nachricht gelöscht“. Nur Nachrichten aus demselben Chat. Auch zum Antworten wischen (nach rechts) |
| Bearbeiten | Nur eigene **Textnachrichten**, nur **15 Minuten** nach dem Senden (wie WhatsApp). Danach steht „Bearbeitet“ an der Nachricht. Die frühere Fassung wird **für die Moderation** aufbewahrt (nicht für andere Nutzer sichtbar), damit niemand Beleidigungen schreibt und vor einer Meldung wegbearbeitet |
| Weiterleiten | Text, Seed und Beitrag, **höchstens 5 Chats auf einmal**, nur Chats, in die man schreiben darf. „Weitergeleitet“ steht an der Nachricht, der ursprüngliche Absender wird **nicht** gezeigt (Datenschutz). Story-Antworten und System-Nachrichten lassen sich nicht weiterleiten |
| Anpinnen | Bis zu **3** angepinnte Nachrichten pro Chat. In 1:1-Chats dürfen beide, in Gruppen **Admins** (der Ersteller kann Mitglieder zu Admins machen). Leiste oben im Chat mit Textanfang, Tippen springt hin, ✕ löst sie. Systemhinweis „… hat eine Nachricht angepinnt“ |
| Für mich löschen | Gilt für jede Nachricht, auch fremde. Sie verschwindet nur für mich, auf allen meinen Geräten. Zurückrufen für alle bleibt nur für eigene Nachrichten |
| Erwähnungen | In Gruppen erkennt das Backend `@nutzername` von Mitgliedern beim Senden. Stufe „Erwähnungen“ bekommt Push nur bei Erwähnung oder Antwort auf eine eigene Nachricht. „Aus“ bekommt nichts. Erwähnungen sind in der Blase gold hervorgehoben, beim Tippen von `@` erscheint eine Mitgliederliste |
| Push bei Reaktionen | „… hat mit ❤️ auf deine Nachricht reagiert“, nur auf **eigene** Nachrichten, gemäß Benachrichtigungsstufe (bei „Aus“ nichts) und nicht, wenn man den Chat gerade offen hat |

## Backend
**Migration** `20261219120000_community_message_actions.sql` (rein additiv, Rückbau-Skript `docs/community/rollback_community_message_actions.sql`):
- `messages`: neue, leere Spalten `reply_to_id uuid` (→ messages, on delete set null), `edited_at timestamptz`, `forwarded boolean default false`, `updated_at timestamptz`. `updated_at` steigt bei Bearbeiten, Zurückrufen und jeder Reaktionsänderung. Weil `messages` schon in der Realtime-Publikation ist, bekommt die Gegenseite dadurch automatisch einen `UPDATE`-Hinweis, ohne neuen Kanal.
- Neue Backend-only-Tabellen (RLS an, keine Client-Policy):
  - `community_message_reactions (message_id, user_id, emoji, created_at)`, Schlüssel `(message_id, user_id)`, Emoji nur aus der festen Liste (Check)
  - `community_message_edits (message_id, previous_body, edited_at)`, nur für Meldungen und Moderation
  - `community_hidden_messages (user_id, message_id, hidden_at)`
  - `community_pinned_messages (conversation_id pk, message_id, pinned_by, pinned_at)`
  - `community_member_preferences (conversation_id, user_id, notify_level 'all'|'mentions'|'off')`. `muted_until` bleibt für alte Builds, „Aus“ setzt beides.
- `community_send_message` bekommt eine neue Fassung mit `reply_to_id` und `forwarded` (die alte Signatur bleibt für alte Builds). Mitgliedschaft, Blockierung, Sperre und Nachrichtenanfragen prüft weiterhin die Datenbank.

**Endpunkte** (`/v1`, Zod, Rate-Limits, Mitgliedschaft und Rechte prüft das Backend):
- `POST /v1/conversations/:id/messages` nimmt optional `reply_to_id` an (additiv)
- `PUT` / `DELETE /v1/conversations/:id/messages/:messageId/reaction` mit `{ emoji }`
- `GET /v1/conversations/:id/messages/:messageId/reactions` für die Liste „Wer hat reagiert“
- `PATCH /v1/conversations/:id/messages/:messageId` mit `{ body }` (bearbeiten)
- `POST /v1/messages/:messageId/forward` mit `{ conversation_ids: [...], client_message_id }` (höchstens 5)
- `PUT` / `DELETE /v1/conversations/:id/pin` mit `{ message_id }`
- `POST /v1/conversations/:id/messages/:messageId/hide` (für mich löschen)
- `PATCH /v1/conversations/:id/membership` nimmt zusätzlich `notify_level` an (additiv)
- `GET /v1/conversations/:id/messages/changes?since=` liefert Nachrichten, die sich seit dem Zeitpunkt geändert haben (bearbeitet, zurückgerufen, Reaktionen). So kommen auch Änderungen an älteren Nachrichten an, die der bisherige Abgleich (nur neuere Nachrichten) nicht sieht.
- Nachrichten in allen Antworten bekommen additiv `reply_to { id, sender, preview, deleted }`, `reactions [{ emoji, count, mine }]`, `edited`, `forwarded`. Der Chat bekommt `pinned_message`. Für mich gelöschte Nachrichten liefert das Backend gar nicht mehr aus.
- Meldungen einer bearbeiteten Nachricht speichern auch die früheren Fassungen.

## App
- **Halten-Menü:** Reaktionsleiste oben, dann Antworten, Kopieren, Bearbeiten (eigene, ≤ 15 Min.), Weiterleiten, Anpinnen / Lösen, Für mich löschen, Zurückrufen (eigene). Melden bleibt unten.
- **Blase:** Zitatblock, Reaktions-Pille, „Bearbeitet“, „Weitergeleitet“, gold hervorgehobene Erwähnungen.
- **Eingabefeld:** Antwortleiste („Antwort an kevin“, ✕), Bearbeiten-Leiste („Nachricht bearbeiten“), Mitgliederliste bei `@` (nur in Gruppen).
- **Chat:** angepinnte Leiste unter dem Kopf. Springen zur Nachricht lädt bei Bedarf ältere Seiten nach (höchstens 5).
- **Weiterleiten:** Auswahl mit Suche über die vorhandenen Chats (`shareTargets`), höchstens 5.
- **Gruppeninfo:** Benachrichtigungen Alle · Erwähnungen · Aus.

## Alte Builds (EAS Updates)
- Alle neuen Felder sind additiv. Alte Builds zeigen Antworten und Weiterleitungen als normale Nachricht, bearbeitete Nachrichten mit neuem Text, aber ohne „Bearbeitet“. Reaktionen und angepinnte Nachrichten sehen sie nicht.
- Für mich gelöschte Nachrichten filtert das Backend, also auch für alte Builds.
- Stufe „Erwähnungen“: Für alte Builds sieht der Chat „nicht stumm“ aus, Push richtet sich trotzdem nach der neuen Stufe.

## Umsetzung in zwei Schritten
- **B2a:** Migration, Antworten, Reaktionen (inkl. Push), Für mich löschen, Änderungs-Abgleich.
- **B2b:** Bearbeiten (mit Moderations-Verlauf), Weiterleiten, Anpinnen, Erwähnungen und Benachrichtigungsstufe.

Nach jedem Schritt gibt es Screenshots und deine Abnahme.

## Tests
- API: Zod, Rechte (nur Mitglieder; nur eigene Nachricht bearbeiten; 15-Min.-Grenze; Anpinnen in Gruppen nur Admin; Weiterleiten nur in erlaubte Chats, höchstens 5; Antwort nur im selben Chat), Blockierung, Idempotenz, Integrationstests gegen Postgres 16 inklusive Rückbau.
- App: Zitat-Vorschau, Reaktions-Zusammenfassung, 15-Min.-Prüfung, Erwähnungs-Erkennung.
- Manuell mit zwei Accounts: jede Aktion, Push bei Reaktion und Erwähnung, alter Build gegen neues Backend.

## Entschieden (09.12.)
1. Zwei Schritte (B2a, dann B2b): **ja**.
2. Anpinnen: **mehrere** angepinnte Nachrichten pro Chat (Vorschlag: höchstens 3, die älteste fällt raus). In Gruppen dürfen **Admins** anpinnen. Der Gruppenersteller kann Mitglieder **zu Admins machen** (und wieder zurückstufen). Das kommt mit B2b, inklusive Rollen in der Gruppeninfo.
3. Push bei Reaktionen auf eigene Nachrichten: **ja**.
4. Reaktionen: **freie Emoji-Wahl schon jetzt**. Im Halten-Menü stehen die 6 Basis-Emojis plus „+“, das „+“ öffnet eine Auswahl mit allen Emojis (Kategorien, zuletzt benutzt). Das Backend prüft, dass es genau ein Emoji ist.
5. Bearbeiten 15 Minuten, frühere Fassung nur für die Moderation: **ja**.

Die Tabelle oben gilt mit diesen Änderungen. B2a bekommt eine eigene Migration (Antworten, Reaktionen, für mich löschen), B2b eine zweite (Bearbeiten, Weiterleiten, Anpinnen, Admins, Erwähnungen).

## Stand B2a (09.12.)

Umgesetzt:
- Migration `20261219120000_community_message_reactions.sql` (Rollback: `rollback_community_message_reactions.sql`):
  `messages.reply_to_id`, `messages.updated_at`, `community_message_reactions`, `community_hidden_messages`,
  Funktionen `community_set_reaction` und `community_send_text_reply`.
- API: `reply_to_id` beim Senden, `PUT/DELETE …/messages/:id/reaction`, `GET …/reactions`, `POST …/hide`,
  `GET …/messages/changes?since=` (Rückrufe und Reaktionen geladener Nachrichten), Push bei Reaktionen.
- App: Antworten (Halten → Antworten oder nach rechts wischen), Zitat in der Blase (Tippen springt zum Original),
  Reaktionsleiste mit 6 Emojis und „+“ für die volle Auswahl (zuletzt benutzte auf dem Gerät), Doppeltipp = ❤️,
  Reaktions-Pille mit „Wer hat reagiert“ (eigene Reaktion dort entfernbar), Für mich löschen.
- Alte Builds: alle neuen Felder sind zusätzlich; ohne `changes_cursor` (altes Backend) überspringt die App den Abgleich.

Reihenfolge beim Ausrollen: erst Migration, dann Backend, dann OTA-Update.

## Stand B2b (09.12.)

Umgesetzt:
- Migration `20261220120000_community_message_edits_pins.sql` (Rollback: `rollback_community_message_edits_pins.sql`,
  vor dem B2a-Rollback ausführen): `messages.edited_at`, `messages.forwarded`, Rolle `admin` in `conversation_members`,
  `community_message_edits` (frühere Fassungen, nur für Meldungen), `community_pinned_messages` (max. 3),
  `community_member_preferences` (Alle · Erwähnungen · Aus). Meldungen einer bearbeiteten Nachricht speichern die
  früheren Fassungen im Snapshot (`previous_versions`).
- API: `PATCH …/messages/:id` (eigene Textnachricht, 15 Min.), `POST …/messages/:id/forward` (bis zu 5 Chats,
  Ergebnis pro Chat), `PUT …/pins` und `DELETE …/pins/:messageId`, `PATCH …/members/:userId` mit `{ role }`
  (nur Ersteller), `PATCH …/membership` mit `{ notify_level }`. Chat und Änderungs-Abgleich liefern `pinned_messages`,
  Nachrichten `edited` und `forwarded`, der Chat `notify_level`.
- Push: Stufe „Erwähnungen“ bekommt nur Nachrichten mit `@name` oder Antworten auf eigene Nachrichten.
- App: Bearbeiten (Leiste im Eingabefeld, „Bearbeitet“ an der Zeit), Weiterleiten (Auswahl bis zu 5 Chats,
  „Weitergeleitet“ ohne Absender), Pin-Leiste unter dem Kopf (Tippen springt hin und zur nächsten, ✕ löst),
  `@`-Vorschläge in Gruppen und gold hervorgehobene Erwähnungen, Gruppeninfo mit drei Stufen und
  „Zum Admin machen“ / „Admin-Rolle entfernen“.
- Systemhinweis „… hat eine Nachricht angepinnt“ nur in Gruppen (alte Builds zeigen unbekannte Hinweise als
  „Gruppe aktualisiert“). Admin-Wechsel erscheinen als Systemhinweis.
- Nachfolge (Nachtrag, Migration `20261220130000_community_admin_succession.sql`): Verlässt der Ersteller die Gruppe oder löscht sein Konto, wird zuerst der dienstälteste Admin Ersteller, ohne Admins wie bisher das älteste Mitglied. Rollback: `docs/community/rollback_community_admin_succession.sql` (vor dem B2b-Rollback ausführen).
  (nicht bevorzugt ein Admin).

Reihenfolge beim Ausrollen: erst Migration, dann Backend, dann OTA-Update.
