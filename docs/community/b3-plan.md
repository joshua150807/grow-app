# B3 – Chats anpinnen, stummschalten, archivieren

Stand: 09.12.2026 · Teil des [Community-Redesigns](./redesign-plan.md) · Branch `claude/peaceful-ritchie-yfm0zc`

## Ziel
In der Chatliste lassen sich Chats für einen selbst ordnen:
- **Anpinnen**: Chat bleibt oben in der Liste
- **Stummschalten** direkt aus der Liste (ohne den Chat zu öffnen)
- **Archivieren**: Chat verschwindet aus der Liste und liegt unter **„Archivierte Chats“**

Alles gilt nur für die eigene Ansicht. Die anderen im Chat merken nichts davon.

## Was es schon gibt
- `conversation_members.muted_until` (Stummschalten) und seit B2b `community_member_preferences.notify_level` (Alle · Erwähnungen · Aus). In Gruppen-Einstellungen und Chat-Menü einstellbar, in der Liste als durchgestrichene Glocke sichtbar.
- `GET /v1/community/conversations`: Liste nach letzter Nachricht sortiert, seitenweise per Cursor.
- `countUnread` liefert die Zahl für Tab- und App-Badge.

## Entscheidungen (Vorschlag)

| Thema | Vorschlag |
|---|---|
| Bedienung | **Chat in der Liste halten** öffnet ein Menü: Anpinnen / Lösen, Stummschalten / Ton an, Archivieren / Aus dem Archiv holen. Zusätzlich **nach links wischen** zeigt die Knöpfe „Anpinnen“ und „Archivieren“ (gleicher Mechanismus wie „Zum Antworten wischen“, keine neue native Abhängigkeit) |
| Anpinnen | Bis zu **3** angepinnte Chats (wie WhatsApp). Sie stehen oben in der Liste mit kleinem Pin-Symbol, untereinander in der Reihenfolge des Anpinnens. Beim 4. kommt der Hinweis „Du kannst bis zu 3 Chats anpinnen“ |
| Stummschalten aus der Liste | Auswahl **8 Stunden · 1 Woche · Immer**. Danach ist der Ton automatisch wieder an. In Gruppen bleibt „Erwähnungen“ in den Gruppen-Einstellungen. Der Chat zeigt weiter die durchgestrichene Glocke, ungelesene Zahl in Grau statt Gold |
| Archivieren | Archivierte Chats verschwinden aus der Liste. Oben in der Liste steht die Zeile **„Archivierte Chats“** mit Anzahl (nur wenn es welche gibt). Sie öffnet eine eigene Seite im gleichen Look, dort lassen sie sich öffnen und per Halten/Wischen zurückholen |
| Neue Nachricht im Archiv | Der Chat **bleibt im Archiv** (wie WhatsApp heute) und schickt **keinen Push**. Die Zeile „Archivierte Chats“ zeigt dann einen Punkt bzw. die Zahl ungelesener Chats |
| Badge | Archivierte Chats zählen **nicht** zum Tab- und App-Badge |
| Anpinnen + Archiv | Wer einen angepinnten Chat archiviert, löst damit den Pin |
| Gruppe verlassen / entfernt | Pin und Archiv der eigenen Mitgliedschaft verfallen damit |
| Nachrichtenanfragen | Lassen sich nicht anpinnen oder archivieren (erst annehmen) |

## Technik
- Migration (additiv): Backend-only-Tabelle `community_chat_states` (pinned_at, archived_at je Mitglied; RLS an, keine Client-Policy).
- Funktion `community_set_chat_state(user, conversation, pinned?, archived?)` mit Prüfung Mitgliedschaft, keine offene Anfrage, höchstens 3 Pins (sonst neuer Fehler `GRPIN` → 409 `CHAT_PIN_LIMIT`), Archivieren löst den Pin.
- API:
  - `PATCH /v1/conversations/:id/state` mit `{ pinned?: boolean, archived?: boolean }` (eigene Route; Stummschalten bleibt `PATCH …/membership`).
  - `GET /v1/conversations?view=main|archived`. **Ohne `view` bleibt alles wie bisher** (alte Builds sehen archivierte Chats weiter normal in der Liste). Mit `view=main` kommen auf der ersten Seite zuerst die angepinnten Chats, dann der Rest ohne Archiv; dazu `archive: { count, unread_chats }`.
  - Jeder Chat bekommt `pinned`, `archived`, `muted_until` ist schon da.
- Push: Archivierte Chats bekommen keinen Push (`getMessageRecipients`). Badge-Zahl ohne archivierte Chats.
- App:
  - `ConversationRow`: Pin-Symbol, graue Zahl bei stumm, Halten-Menü, Wischen.
  - `CommunityHomeScreen`: Zeile „Archivierte Chats“, angepinnte oben.
  - Neue Seite `ArchivedChatsScreen` (Route `community/archived`).
  - Chat-Menü (⋮) im Chat bekommt „Archivieren“ und „Anpinnen“.
  - Optimistisch mit Rücknahme bei Fehler.
- Tests: Integrationstests gegen Postgres 16 (Rechte, 3er-Grenze, Archiv löst Pin, verlassen, kein Push, Badge, Rückbau), Route-Tests, App-Tests für Normalizer und Sortierung. Danach Screenshots.

## Antworten (10.12.2026)
1. Neue Nachricht im Archiv: **bleibt im Archiv, kein Push**.
2. Höchstens **3** angepinnte Chats.
3. Stummschalten aus der Liste mit **8 Stunden · 1 Woche · Immer**.
4. **Wischen nach links** zusätzlich zum Halten-Menü.

## Stand B3 (umgesetzt, Abnahme offen)
- Migration `20261221120000_community_chat_states.sql`, Rollback `docs/community/rollback_community_chat_states.sql`.
- Funktion `community_set_chat_state`: Mitgliedschaft geprüft (sonst 404), offene Anfragen 400, höchstens 3 Pins (`GRPIN` → 409 `CHAT_PIN_LIMIT`, per Advisory-Lock auch bei parallelen Anfragen), Archivieren löst den Pin, Anpinnen holt aus dem Archiv. Verlassen/Entfernen löscht den Zustand (Trigger), Kontolöschung über Fremdschlüssel.
- `GET /v1/conversations?view=main|archived`: ohne `view` unverändert (alte Builds). Jeder Chat hat `pinned` und `archived`.
- Push (Nachrichten und Reaktionen) und Badge (`unread-count`) lassen archivierte Chats aus. Das gilt auch für alte Builds, weil es das Backend entscheidet.
- App:
  - Chatliste: angepinnte Chats oben mit Pin, stumme Chats mit grauer Zahl, Zeile „Archivierte Chats“ (Anzahl, Punkt bei Ungelesenem).
  - Nach links wischen: Anpinnen/Lösen und Archivieren/Zurückholen.
  - Gedrückt halten: Anpinnen, Stummschalten (8 Stunden · 1 Woche · Immer) bzw. Ton an mit „Stumm bis …“, Archivieren.
  - Neue Seite `community/archived`.
  - ⋮-Menü im Chat als eigenes Blatt (Profil/Gruppeninfo, Anpinnen, Stummschalten, Archivieren, Melden), weil Android in Alerts nur 3 Knöpfe zeigt.
- Bewusst so gelassen:
  - Die Suche in der Chatliste durchsucht nur die geladene Liste, nicht das Archiv.
  - Zeitweises Stummschalten setzt in Gruppen die Stufe „Erwähnungen“ zurück (danach wieder „Alle“).
- Deploy-Reihenfolge: Migration → Backend → OTA. Eine neue App gegen ein altes Backend bekäme bei `view` einen 400.
- Tests: 5 Integrationstests gegen Postgres 16 (Pins und Cursor, Archiv mit Push/Badge, Rechte und Verlassen, Client-Sperre, Rückbau), 6 Route-Tests, App-Tests für `chatListState` und die Normalizer.
