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
- Migration (additiv): `conversation_members.pinned_at timestamptz`, `conversation_members.archived_at timestamptz`. Keine neuen Tabellen, keine Client-Rechte (Schreiben nur über das Backend).
- Funktion `community_set_chat_state(user, conversation, pinned?, archived?)` mit Prüfung Mitgliedschaft, keine offene Anfrage, höchstens 3 Pins (sonst neuer Fehler `GRPIN` → 409 `CHAT_PIN_LIMIT`), Archivieren löst den Pin.
- API:
  - `PATCH /v1/community/conversations/:id/membership` nimmt zusätzlich `{ pinned: boolean }` bzw. `{ archived: boolean }` an (dieselbe Route wie Stummschalten; alte Builds schicken weiter `muted_until`).
  - `GET /v1/community/conversations?view=main|archived`. **Ohne `view` bleibt alles wie bisher** (alte Builds sehen archivierte Chats weiter normal in der Liste). Mit `view=main` kommen auf der ersten Seite zuerst die angepinnten Chats, dann der Rest ohne Archiv; dazu `archived_count` und `archived_unread`.
  - Jeder Chat bekommt `pinned`, `archived`, `muted_until` ist schon da.
- Push: Archivierte Chats bekommen keinen Push (`getMessageRecipients`). Badge-Zahl ohne archivierte Chats.
- App:
  - `ConversationRow`: Pin-Symbol, graue Zahl bei stumm, Halten-Menü, Wischen.
  - `CommunityHomeScreen`: Zeile „Archivierte Chats“, angepinnte oben.
  - Neue Seite `ArchivedChatsScreen` (Route `community/archived`).
  - Chat-Menü (⋮) im Chat bekommt „Archivieren“ und „Anpinnen“.
  - Optimistisch mit Rücknahme bei Fehler.
- Tests: Integrationstests gegen Postgres 16 (Rechte, 3er-Grenze, Archiv löst Pin, verlassen, kein Push, Badge, Rückbau), Route-Tests, App-Tests für Normalizer und Sortierung. Danach Screenshots.

## Fragen
1. Neue Nachricht in einem archivierten Chat: **im Archiv bleiben, ohne Push** (Vorschlag) oder automatisch zurück in die Liste?
2. Höchstens **3** angepinnte Chats in Ordnung?
3. Stummschalten aus der Liste mit **8 Stunden · 1 Woche · Immer**, oder nur „An/Aus“ wie bisher?
4. Wischen nach links zusätzlich zum Halten-Menü, oder reicht das Halten-Menü?
