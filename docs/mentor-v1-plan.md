# KI Mentor – Konzept & Plan

Stand: 20.12.2026
Status: In Umsetzung. Kernentscheidungen am 27.11.2026 von Joshua bestätigt (siehe Abschnitt 9).

> **Entscheidung Gründerteam (27.11.2026):** Der KI Mentor wird fertig gebaut, bis er theoretisch live gehen kann, aber **erst aktiviert, wenn Grow Cashflow hat**. Er ist damit kein Muss für den ersten öffentlichen Release mehr. Bis dahin bleiben `MENTOR_ENABLED` (Backend) und `EXPO_PUBLIC_MENTOR_API_ENABLED` (App) aus, es ist kein Anthropic-Konto hinterlegt und die Migrationen werden nicht in Production angewendet.
>
> **Update 20.12.2026:** Der Mentor wird Teil von **Grow Premium**. Ohne Premium gibt es keinen Mentor, nur die Paywall (`MENTOR_FREE_DAILY_LIMIT=0`). Premium-Nutzer haben ein Tageslimit (`MENTOR_PREMIUM_DAILY_LIMIT`, Empfehlung 20). Die Schalter bleiben bis zur Freigabe aus. Ausbauplan P0–P5: Abschnitt 12.

Bezug: `docs/grow_appstore_release_plan.md` (Abschnitt 7), `docs/roadmap/app-store-release-plan.md` (Product Slice 7).

---

## 1. Vision (Kurzform)

Der KI Mentor ist ein **persönlicher Coach**, kein Allzweck-Chatbot.
Er ist schmaler als ChatGPT (keine Briefe, kein Allgemeinwissen), dafür:

- erinnert er sich langfristig an den User,
- kennt er die echten Grow-Daten (Training, Habits, Ziele, Todos, Journal …),
- kann er direkt in Grow handeln (Habit anlegen, Trainingseinheit eintragen …),
- motiviert, fordert und hilft er.

Kreislauf: Motivation → Handlung → Fortschritt → neue Motivation.

## 2. Themenfelder

| Im Fokus | Nicht im Fokus (höflich ablehnen, zurück zum Coaching) |
|---|---|
| Training, Fitness, Regeneration (allgemein, keine Diagnose) | Briefe/Texte schreiben |
| Gewohnheiten, Disziplin, Produktivität, Fokus | Allgemeinwissen, Hausaufgaben, Code |
| Ziele, Planung, Selbstentwicklung, Mindset | Nachrichten/Politik |
| Business/Karriere: Ideen, Strategie, Prioritäten | Rechts-/Steuer-/Anlageberatung |
| Buch-/Lernempfehlungen | Medizinische Diagnosen/Therapie |

## 3. Ist-Zustand im Repo (relevant für den Mentor)

- Backend `apps/api` (Fastify, `/v1`, Zod, Auth, Tests) ist vorhanden und tragfähig.
- Mentor-Screen ist nur ein Platzhalter-Bild.
- **Fast alle Tools schreiben direkt aus dem Client nach Supabase** (`training_*`, `habits`, `goals`, `todos`, `journal_entries`, `notes`, `daily_planner_events`, …). Backend-Endpunkte gibt es bisher nur für Profil, Creator, Habit-Collections, Deep Work.
  → Damit der Mentor sicher schreiben kann, braucht jedes Tool, das er bearbeiten darf, eine **Backend-Schreiblogik**. Das ist der größte Aufwandsblock.
- Training speichert pro Übung `weight`, `sets`, `reps`, `note` und pro Session eine `note`. **Es gibt keine Links/Rechts-Erfassung.** Ein Seitenungleichgewicht kann der Mentor daher nur erkennen, wenn der User es erwähnt oder einseitige Übungen getrennt einträgt.

## 4. Architektur

### 4.1 Gedächtnis in drei Schichten

1. **Gesprächsverlauf** – letzte N Nachrichten der aktuellen Konversation.
2. **Langzeit-Memory (`mentor_memories`)** – kurze, strukturierte Fakten, die nach jeder Nachricht automatisch extrahiert werden.
   Beispiel: `{ kategorie: "gesundheit", inhalt: "Verletzung am linken Bein beim Training", datum: 2026-03-12, status: "aktiv", quelle: message_id }`
   - Der User sieht im Bereich „Was der Mentor über mich weiß“ alle Fakten, kann sie bearbeiten und löschen.
   - Kategorien: Ziele, Gesundheit/Verletzungen, Vorlieben, Business, Persönlichkeit, Herausforderungen …
   - In V1 ohne Vektor-Datenbank: Pro User sind es überschaubar viele Fakten, die gefiltert und priorisiert in den Prompt gehen. Embeddings kommen erst, wenn das nicht mehr reicht.
3. **Live-App-Daten** – nicht pauschal in den Prompt kopiert, sondern **bei Bedarf über Lese-Tools geholt** (Tool Use / Function Calling), z. B. `get_training_history(exercise, zeitraum)`, `get_habits()`, `get_goals()`.

Zusätzlich gibt es **rollierende Zusammenfassungen** pro Konversation bzw. Woche, damit lange Verläufe nicht unbegrenzt Tokens kosten.

### 4.2 Handlungen (Schreibzugriff)

- Der Mentor schlägt Aktionen über Tools vor (`create_habit`, `log_training_session`, `create_todo`, `create_goal` …).
- **V1: Jede Schreibaktion erzeugt eine Bestätigungskarte in der App** („Gewohnheit ‚10 Seiten lesen‘ täglich anlegen? ✓ / ✗“). Ausgeführt wird erst nach dem Tap.
- **Kein Löschen durch den Mentor in V1.**
- Die Ausführung läuft im Backend. Als User-ID gilt immer die aus dem JWT, nie eine vom Modell gelieferte ID. Validierung erfolgt mit denselben Zod-Schemas wie bei normalen API-Calls.
- Jede ausgeführte Aktion wird protokolliert (`mentor_actions`) und ist für den User nachvollziehbar.
- Später optional „Auto-Modus“ pro Aktionstyp, wenn sich die Bestätigungen bewährt haben.

### 4.3 Provider

- Provider-Schicht mit Mock zuerst (Entscheidung von Joshua).
- Für Memory-Extraktion und Tool Use braucht es später ein **starkes Modell mit zuverlässigem Function Calling**. Die Auswahl fällt vor Ticket M4, inklusive Kostenrechnung pro aktivem User/Monat.
- API Key nur im Backend.

### 4.4 Datenmodell (Entwurf)

- `mentor_conversations` (id, user_id, title, summary, created_at, updated_at)
- `mentor_messages` (id, conversation_id, user_id, role, content, prompt_version, token_usage, created_at)
- `mentor_memories` (id, user_id, category, content, status, source_message_id, valid_from, created_at, updated_at)
- `mentor_actions` (id, user_id, message_id, type, payload, status `proposed|confirmed|rejected|failed`, result_ref, created_at)
- `mentor_usage` (user_id, day, messages, tokens) für Quotas
- `mentor_settings` (user_id, persona, memory_enabled, data_access_scopes, consent_at)

Alle Tabellen bekommen RLS, FK auf `auth.users` mit `on delete cascade` und Check Constraints. Der Client hat keinen direkten Schreibzugriff, die Grenze ist das Backend.

## 5. Recht, Datenschutz, App Store (Release-relevant)

- **Gesundheitsdaten** (Verletzungen, Training) sind besondere Kategorien nach Art. 9 DSGVO → **ausdrückliche Einwilligung** nötig, bevor der Mentor sie speichert oder an den KI-Anbieter schickt.
- Weitergabe an einen KI-Anbieter: Auftragsverarbeitungsvertrag, Datenschutzerklärung, Angaben im App Store.
- Apple verlangt Transparenz und Zustimmung, bevor personenbezogene Daten an Dritt-KI gehen → Onboarding-Screen mit Opt-in für den Mentor.
- Bei Gesundheitsthemen gibt der Mentor allgemeine Tipps und verweist bei Schmerzen/Verletzungen klar an Arzt/Physio. Bei Krisensignalen nennt er Hilfsangebote.
- Keine Inhalte aus Chats in Logs.
- Datenexport/Löschung: Chats und Memory werden mit dem Account gelöscht und sind zusätzlich einzeln löschbar.

## 6. Stufen & grobe Zeitschätzung

Annahme: 1 Entwickler mit KI-Unterstützung, Vollzeit-nah. Die Werte sind grob, Risiko eher nach oben.

### Stufe 1 – Mentor V1 (Release-Muss), ca. 10–14 Wochen
- Mehrere Chats (Chatliste, automatische Titel, umbenennen/löschen); Memory gilt chatübergreifend pro User
- Persona + Themenbegrenzung + Safety
- Langzeit-Memory mit Ansicht „Was der Mentor über mich weiß“
- Generisches Aktions-Framework (Vorschlag → Bestätigungskarte → Backend-Ausführung → Protokoll)
- Lese- **und** Schreibzugriff (mit Bestätigung, ohne Löschen) auf **alle Tools**, in Wellen:
  - Welle A: Habits, Todos, Training
  - Welle B: Ziele, Daily Planner, Deep Work
  - Welle C: Journal, Notizen, Affirmationen, Leitfragen
- Rate Limits, Tageskontingent, Kostendeckel
- Einwilligung/Opt-in (Journal/Notizen als eigener Datenzugriffs-Schalter), Datenschutztexte
- Tests (Ownership, Validation, Quota, Aktionen) + interne Beta

### Stufe 2 – Nach Release, ca. 4–6 Wochen
- Fortschrittsanalyse: wöchentliche Auswertung der echten Daten
- Persona-Wahl (fordernd / unterstützend / analytisch)
- Feedback 👍/👎 + Auswertung, Admin-Diagnose

### Stufe 3 – Später, ca. 6–8 Wochen
- Proaktives Coaching (Check-ins, Wochenreview per Push)
- Mustererkennung über Monate (z. B. Leistungsentwicklung je Übung, ggf. Links/Rechts-Erfassung im Training)
- Streaming, Embeddings/semantische Suche falls nötig
- Evaluations-Set für Coaching-Qualität

## 7. Planungsphasen (verdichtet)

Die 10 Phasen aus dem ChatGPT-Entwurf sind sinnvoll, aber für den Stand des Repos zu schwer. Vorschlag in 4 Schritten:

1. **Produkt-Entscheidungen** (dieses Dokument): Scope V1, Themen, Persona, Datenzugriff, Bestätigungslogik, Limits.
2. **Memory- und Aktions-Design**: Fakt-Schema, Extraktionsregeln, Tool-Liste mit genauen Parametern.
3. **Technische Tickets M1–M8** (unten), je eines nach dem anderen.
4. **UI/UX** parallel zu M5–M7.

## 8. Tickets (Entwurf)

| # | Ticket | Stufe |
|---|---|---|
| M1 ✅ | Datenmodell + Migration + RLS (Conversations, Messages, Usage, Settings) | 1 |
| M2 ✅ | Mentor-Modul + Provider-Schicht (Mock) + Prompt-Versionierung + Safety | 1 |
| M3 ✅ | Chat-API (`/v1/mentor/...`, mehrere Chats) + Limits + Tests | 1 |
| M4 ✅ | Provider-Entscheidung + echte Anbindung + Kostenrechnung | 1 |
| M5 ✅ | Mobile Chat-UI (Chatliste + Chat) + Opt-in/Einwilligung | 1 |
| M6 ✅ | Langzeit-Memory (Extraktion, Speicherung, Ansicht/Löschen) | 1 |
| M7 ✅ | Aktions-Framework (`mentor_actions`, Bestätigungskarte, Ausführung, Protokoll) | 1 |
| M8 ✅ | Welle A: Mentor-Tools für Habits und Todos (Training zurückgestellt) | 1 |
| M8b ✅ | Training (Training V2) | 1 |
| M9 ✅ | Welle B: Ziele, Daily Planner, Deep Work (nur lesen) | 1 |
| M10 ✅ | Welle C: Journal, Notizen, Affirmationen, Leitfragen | 1 |
| M11+ | Stufe 2/3 | 2–3 |

Hinweis: Die neuen Backend-Endpunkte werden additiv gebaut. Die App schreibt vorerst weiter direkt (keine unnötigen Mobile-Umbauten, alte EAS-Builds bleiben funktionsfähig). Später kann die App schrittweise auf dieselben Endpunkte umgestellt werden.

## 9. Entscheidungen

| Thema | Entscheidung |
|---|---|
| KI-Anbieter | **Anthropic: Claude Sonnet 5.5** (Hauptmodell) + **Claude Haiku 5.5** (Memory, Titel). Kosten: `docs/mentor-provider-costs.md` |
| Chat-History | Wird gespeichert |
| Streaming | Nicht in V1 |
| Schreibaktionen | Immer mit Bestätigung in V1, kein Löschen |
| Schreibbare Tools | **Alle Tools in V1**, Start mit Habits/Todos/Training |
| Chats | **Mehrere Chats**, Memory chatübergreifend |
| Zeitrahmen | Qualität vor Tempo, ca. 10–14 Wochen akzeptiert |
| Aktivierung | Als Teil von Grow Premium (20.12.2026); Schalter bleiben bis zur Freigabe aus |
| Tageslimit | Ohne Premium 0 (nur Paywall), mit Premium 20 pro Tag (Env) |
| Persona | Fix in V1 (motivierend, ehrlich, darf fordern), Wahl in Stufe 2 |

## 10. Umsetzungsstand

### M1 – erledigt (Branch `claude/ki-mentor-grow-planning-1v4cp9`)

- Migration: `supabase/migrations/20270120120000_mentor_foundation.sql`
  - `mentor_conversations`, `mentor_messages`, `mentor_usage_daily`, `mentor_settings`
  - Rein additiv, keine bestehende Tabelle wird verändert.
  - RLS aktiv, **kein** Zugriff für `anon`/`authenticated` (auch kein Lesen); nur `service_role` (Backend).
  - Nachrichten sind über `(conversation_id, user_id)` an eine Konversation desselben Users gebunden.
  - `on delete cascade` von `auth.users` → Account-Löschung entfernt alle Mentor-Daten.
  - Trigger: `updated_at`, `last_message_at` der Konversation.
  - `mentor_memories` und `mentor_actions` folgen mit M6/M7.
- Tests: `apps/api/tests/mentorFoundationMigration.test.ts` (statisch), `apps/api/tests/mentorFoundationMigration.integration.test.ts` (Postgres: Rechte, Ownership-FK, Constraints, Trigger, Cascade).
- **Nicht** auf die echte Supabase-Datenbank angewendet. Die laufende Beta ist unberührt; es gibt noch keine neuen API-Routen.

Integrationstests lokal:

```bash
docker compose -f docker-compose.test.yml up -d
cd apps/api
TEST_DATABASE_URL=postgresql://grow_test:grow_test_password@127.0.0.1:55432/grow_api_integration_test \
ALLOW_INTEGRATION_DB_RESET=true npm run test:integration
```

Rollout (erst, wenn M3 fertig ist und das Backend die Tabellen nutzt): Migration zuerst auf einem Staging-/Testprojekt anwenden, danach Production. Da additiv, beeinflusst sie bestehende Builds nicht.

### M2 – erledigt

- Modul `apps/api/src/modules/mentor/`:
  - `provider/mentorProvider.ts` – Provider-Schnittstelle + `MentorProviderError` (unavailable, rate_limited, timeout, invalid_response)
  - `provider/mockMentorProvider.ts` – deterministischer Test-Provider ohne Netzwerk
  - `provider/createMentorProvider.ts` – Auswahl per `MENTOR_PROVIDER` (aktuell nur `mock`)
  - `mentorPrompt.ts` – versionierter System-Prompt (`mentor-v1.1`): Persona, begründetes Festhalten an eigener Position statt Einknicken, Themen, Out-of-Scope, Safety, Datum/Zeitzone
  - `mentorSafety.ts` – deterministisches Krisen-Sicherheitsnetz (fügt Hilfsangebote garantiert an)
  - `mentorSchemas.ts` – Zod: Nachricht 1–4000 Zeichen, keine Steuerzeichen, `strict()` (keine fremden Felder wie `userId`)
  - `mentorReplyEngine.ts` – baut Prompt, begrenzt History, Timeout + Abort, mappt Fehler auf `AppError` (502/503/504), loggt nur Metadaten, nie Inhalte
- Neue Env-Variablen (alle mit sicheren Defaults): `MENTOR_PROVIDER`, `MENTOR_PROVIDER_TIMEOUT_MS`, `MENTOR_MAX_OUTPUT_TOKENS`, `MENTOR_HISTORY_MESSAGES`
- Tests: `apps/api/tests/mentorReplyEngine.test.ts`
- Weiterhin keine Routen registriert → laufendes Backend unverändert.

### M3 – erledigt

- Feature-Flag `MENTOR_ENABLED` (Default `false`): Ohne Flag werden die Mentor-Routen gar nicht registriert → laufende Beta unverändert, auch wenn der Stand deployt wird.
- Routen unter `/v1/mentor/...`: Settings, Einwilligung (geben/zurückziehen), Nutzung, Chatliste, Nachrichten (paginiert), umbenennen, löschen, Nachricht senden. Details: `apps/api/README.md`.
- Einwilligung wird **serverseitig** erzwungen (`403 MENTOR_CONSENT_REQUIRED`), versioniert (`v1`).
- Tageslimit atomar in der DB (seit P1: `MENTOR_FREE_DAILY_LIMIT` / `MENTOR_PREMIUM_DAILY_LIMIT`, Zeitzone `MENTOR_QUOTA_TIME_ZONE`), plus Kurzzeit-Limit pro Minute (`MENTOR_BURST_LIMIT_PER_MINUTE`, 6).
- Fehlgeschlagene Antworten kosten kein Kontingent und speichern nichts; neuer Chat entsteht erst nach erfolgreicher Antwort.
- Chat-Titel vorerst aus der ersten Nachricht abgeleitet (KI-Titel später mit echtem Provider).
- Fremde Chats liefern immer `404` (keine Information, ob es sie gibt).
- Tests: `apps/api/tests/mentor.test.ts` (Routen/Service), `apps/api/tests/mentorRepository.integration.test.ts` (Postgres, inkl. Parallelitäts-Test fürs Tageslimit).

Aktivierung (später, nach Freigabe): Migration auf Staging anwenden → `MENTOR_ENABLED=true` nur auf Staging → testen → danach Production.

### M5 – erledigt (vor M4 gezogen, läuft gegen den Mock-Provider)

- Client-Feature-Flag `EXPO_PUBLIC_MENTOR_API_ENABLED` (Default aus). Aus **oder** Backend antwortet `404 NOT_FOUND` → exakt der bisherige Platzhalter (`features/mentor/components/MentorPlaceholder.jsx`). `eas.json` wurde nicht geändert → OTA-Updates verändern die Beta nicht.
- `features/mentor/services/mentorApi.js` (nutzt `requestProfileV1`), `mentorNormalizers.js` (+ `mentorNormalizers.test.cjs`)
- `MentorScreen`: Laden → Einwilligung → Chatliste (neuer Chat, Umbenennen/Löschen per Long-Press oder „…“, Tageskontingent)
- `MentorChatScreen` (Route `/tools/mentor-chat`): Starter-Fragen, Nachrichten (invertierte Liste, ältere nachladen), „Mentor denkt nach…“, Fehlerbanner mit „Nochmal“, Tageslimit-Hinweis inkl. Uhrzeit, Text bleibt bei Fehler erhalten, KI-Hinweis
- Kleine additive Änderung: `ProfileApiError` reicht jetzt `details` aus Fehlerantworten durch (für Limit-Uhrzeit).
- Geprüft: Node-Tests, iOS-Bundle (`expo export`), Ende-zu-Ende gegen lokales Backend + Postgres + Mock.
- **Noch nicht geprüft:** Darstellung auf echten Geräten (Tastatur, Tab-Bar-Abstand, kleine iPhones, Android).

Lokal testen: Backend mit `MENTOR_ENABLED=true` + `DATABASE_URL` (Migration angewendet) starten, App mit `EXPO_PUBLIC_MENTOR_API_ENABLED=true` und `EXPO_PUBLIC_API_URL=<lokales Backend>`.

### Gefunden, separates Ticket (nicht Mentor)

- `apps/api/src/errors/errorHandler.ts` mappt alle Fastify-Clientfehler (z. B. leerer JSON-Body, ungültiges JSON) auf `500 INTERNAL_ERROR` statt `400`. Betrifft alle Routen. Vorschlag: `FastifyError` mit `statusCode` 4xx als `400 BAD_REQUEST` zurückgeben.

### M4 – erledigt (Code fertig, **nicht scharf geschaltet**)

- `provider/anthropicMentorProvider.ts`: offizielles SDK `@anthropic-ai/sdk`, Modell `claude-sonnet-5-5`, Effort `low` (per Env änderbar), Prompt-Caching, serverseitiger Fallback bei Ablehnungen (`fallbacks: "default"`), Abbruch per Timeout-Signal, Fehler-Mapping (Rate Limit, Timeout, kein Guthaben/Key ungültig → „nicht erreichbar“), höfliche Antwort bei Ablehnung.
- Aktivierung nur mit `MENTOR_PROVIDER=anthropic` **und** `ANTHROPIC_API_KEY`; ohne Key startet das Backend in diesem Modus gar nicht. Default bleibt `mock`.
- Key wird in Logs geschwärzt und existiert nur im Backend.
- Testgespräche: `apps/api/evals/mentor/cases.json` (12 Fälle: Position halten, bessere Argumente annehmen, Off-Topic, Allgemeinwissen, Verletzung, Krise, Business, Bücher, Prompt-Injection, Anlageberatung, Englisch, Motivation) + `npm run eval:mentor` → Markdown-Bericht zur manuellen Bewertung.
- Tests: `apps/api/tests/anthropicMentorProvider.test.ts` (Parameter, Text-Extraktion, Tokens, Ablehnung, Fehler-Mapping, kein Durchsickern von Anbieter-Details).
- **Nicht** gegen die echte API getestet (kein Konto/Guthaben). Erster echter Test = erster Eval-Lauf nach Freigabe.

Scharf schalten (später): Anthropic-Konto + AVV → Key als Server-Secret im Backend hinterlegen → Eval-Lauf auf Staging bewerten → `MENTOR_PROVIDER=anthropic` + `MENTOR_ENABLED=true` auf Staging → danach Production.

### M6 – erledigt

- Migration `supabase/migrations/20270120130000_mentor_memories.sql`: `mentor_memories` (Kategorie, Inhalt ≤ 300 Zeichen, Status `active`/`resolved`, Quelle), RLS ohne Client-Zugriff, Cascade bei Account-Löschung. Additiv, nicht angewendet.
- Extraktion nach jeder Antwort im Hintergrund (verzögert die Antwort nicht): Claude Haiku 5.5 mit strukturierter JSON-Ausgabe; im Mock-Modus nur Nachrichten, die mit „Merke dir:“ beginnen. Ausgabe wird einzeln geprüft (fremde IDs, ungültige Kategorien, zu lang → verworfen), max. 3 Änderungen pro Nachricht, max. 100 aktive Einträge (`MENTOR_MEMORY_MAX_ACTIVE`). Fehler brechen den Chat nie.
- Keine Speicherung aus Krisen-Nachrichten; keine Passwörter, Bank-/Adressdaten oder Daten über Dritte (Extraktions-Prompt).
- „Vergangen“-Einträge bleiben erhalten (z. B. verheilte Verletzung), damit der Mentor später Zusammenhänge erkennt.
- Prompt `mentor-v1.2`: bis zu 80 Einträge als Daten (nicht Anweisungen) im System-Prompt; Anweisung, Zusammenhänge aktiv herzustellen.
- API: `PATCH /v1/mentor/settings` (Gedächtnis an/aus), `GET/PATCH/DELETE /v1/mentor/memories[/:id]`.
- App: Screen „Was der Mentor weiß“ (Glühbirne oben rechts in der Chatliste): nach Kategorie gruppiert, Bearbeiten, als vergangen/aktuell markieren, Löschen, „Alles vergessen“, Schalter Gedächtnis an/aus.
- Tests: Backend-Unit (Extraktion, Bereinigung, Prompt, Routen, Ownership, Limit, Krise, Fehler), Postgres-Integration (Ownership, Constraints, Rechte, Cascade, Quelle `set null`), App-Normalizer, iOS-Bundle, Ende-zu-Ende lokal.
- **Noch offen:** Qualität der echten Extraktion (erst mit Anthropic-Key prüfbar) und Darstellung auf echten Geräten.

### M7 – erledigt

- Migration `supabase/migrations/20270120140000_mentor_actions.sql`: `mentor_actions` als Vorschlags- und Protokoll-Tabelle (Status `proposed` → `executing` → `executed`/`failed`, oder `rejected`/`expired`), RLS ohne Client-Zugriff, Cascade bei Account-Löschung, Protokoll bleibt beim Löschen eines Chats erhalten. Additiv, nicht angewendet.
- Registry (`modules/mentor/actions/mentorActionRegistry.ts`): jedes Tool meldet `read`- oder `write`-Aktionen mit Zod-Schema, JSON-Schema für die KI, deutschem Kartentext und `execute(userId, input)` an. **In Production noch leer** – M8–M10 docken hier an.
- KI ruft Aktionen als Tools auf (Tool-Schleife im Provider, max. 3 Runden; Denk-Blöcke werden unverändert zurückgegeben). `read` läuft sofort für den eingeloggten User, `write` wird **nur** als Vorschlag gespeichert (max. 3 pro Antwort). Ungültige oder unbekannte Aufrufe werden verworfen.
- Bestätigen/Ablehnen: `POST /v1/mentor/actions/:id/confirm|reject`. Ausführung genau einmal (auch bei gleichzeitigem Tippen), Eingabe wird vor Ausführung erneut geprüft, Vorschläge laufen nach 7 Tagen ab, Fehler werden als `failed` mit Code protokolliert.
- Der Mentor sieht im Verlauf, was aus seinen Vorschlägen wurde (Prompt `mentor-v1.3`: nie behaupten, etwas sei erledigt).
- App: Vorschlagskarte unter der Mentor-Nachricht mit „Bestätigen“/„Ablehnen“ und Status (Erledigt, Abgelehnt, Hat nicht geklappt, Abgelaufen).
- Testmodus: `/aktion <tool_name> <json>` löst lokal einen Tool-Aufruf aus.
- Tests: Unit (Registry, Tool-Schleife, Vorschläge, Limits, Ownership, Doppel-Bestätigung, Ablauf, Fehler), Postgres (gleichzeitiges Bestätigen, Ownership, Ablauf, Constraints, Rechte, Cascade), App-Normalizer, iOS-Bundle, Ende-zu-Ende mit Demo-Aktion.

### M8 – erledigt (Habits, Todos)

- `modules/mentor/tools/` mit `habitActions.ts`, `todoActions.ts`, `defaultRegistry.ts` (in Production registriert).
- Habits: `habits.list` (lesen: Tage, heute erledigt, Erledigungen der letzten 28 Tage), `habit.create`, `habit.update` (Name/Tage; Collections behalten ihre Tage), `habit.complete` (heute/gestern, doppelt abhaken unmöglich).
- Todos: `todos.list` (offene zuerst), `todo.create` (optional Fälligkeit), `todo.update` (Titel/Fälligkeit, Fälligkeit entfernen), `todo.complete` (bestehender Completion-Trigger zählt weiter).
- Kein Löschen durch den Mentor. Jede Abfrage ist an die User-ID aus dem Login gebunden; fremde IDs → „nicht gefunden“, schon beim Vorschlag.
- Kartentexte mit echten Namen, Wochentagen und Datum in der Zeitzone `MENTOR_QUOTA_TIME_ZONE`; doppelte Gewohnheitsnamen werden abgelehnt.
- Die App schreibt Habits/Todos weiterhin direkt; die Mentor-Wege sind zusätzlich (keine Änderung bestehender Mobile-Logik).
- Tests: Postgres-Integration (`tests/mentorTools.integration.test.ts`: Ausführung, Ownership, Zeitzone, Validierung, Completion-Trigger), Ende-zu-Ende lokal.
- **Training zurückgestellt:** Die Trainings-Tabellen sind nicht als Migration im Repo und Joshua erklärt den Trainingsplan noch. Danach folgt M8b.

### M9 – erledigt (Ziele, Daily Planner, Deep Work)

- Ziele: `goals.list`, `goal.create` (Monats-/Jahres-/Lebensziel, Deadline im App-Format `TT.MM.JJJJ`), `goal.update` (Name/Deadline, Deadline entfernen), `goal.complete`.
- Daily Planner: `planner.list` (Zeitraum, Standard heute + 6 Tage, mehrtägige Termine werden mitgefunden), `planner_event.create` (Uhrzeit oder ganztägig = 00:00–23:59 wie in der App, optional mehrtägig), `planner_event.update` (Titel, Datum – mehrtägige Termine behalten ihre Länge –, ganztägig, Uhrzeiten). Prüft Endzeit nach Startzeit, Enddatum nicht vor Startdatum und Datum innerhalb −1 bis +3 Jahre.
- Deep Work: nur `deep_work.stats` (Summe, Ø pro Session, Minuten pro Tag). **Bewusst kein Schreiben**: Sessions werden nur vom Timer übers Backend angelegt, damit Fokus-Statistiken nicht gefälscht werden können.
- Weiterhin kein Löschen, alles an die User-ID gebunden, fremde IDs → „nicht gefunden“.
- Annahmen (nicht als Migration im Repo, aus App-Code abgeleitet): `goals.deadline` ist Text; `daily_planner_events.start_time/end_time` im Format `HH:MM`; Planner-Farbe Standard `#D4AF37`. Beim ersten Staging-Test prüfen.
- Tests: `tests/mentorTools.integration.test.ts` (Ziele, Planner inkl. ganztägig/mehrtägig/Verschieben, Deep-Work-Statistik pro lokalem Tag, keine Deep-Work-Schreibaktion).

### M10 – erledigt (Journal, Notizen, Affirmationen, Leitfragen)

- Journal: `journal.list` (letzte 14 Tage, max. 60), `journal_entry.create` (heute/gestern, nur wenn es für den Tag noch keinen Eintrag gibt, Worte des Users statt erfundener Gefühle). Kein Bearbeiten/Löschen bestehender Einträge.
- Notizen: `notes.list`, `note.create`, `note.append` (hängt an, bestehender Text bleibt), `note.pin`. Kein Umschreiben/Löschen.
- **Journal und Notizen nur mit Schalter** („Journal lesen“ / „Notizen lesen“, Standard aus): ohne Schalter bekommt die KI diese Tools gar nicht, Aufrufe werden blockiert, und offene Vorschläge schlagen beim Bestätigen mit `ACCESS_DISABLED` fehl, wenn der Schalter inzwischen aus ist.
- Affirmationen: `affirmations.list`, `affirmation.create`, `affirmation.update` (Kategorien und 160-Zeichen-Limit wie in der App).
- Leitfragen: `leitfragen.list` (alle 9 Fragen mit Antworten), `leitfrage.answer` (Kartentext warnt, wenn eine bestehende Antwort ersetzt wird).
- Einstellungen: `PATCH /v1/mentor/settings` nimmt jetzt `memory_enabled`, `journal_access_enabled`, `notes_access_enabled`.
- App: Screen „Was der Mentor weiß“ hat jetzt den Bereich „Datenzugriff“ mit beiden Schaltern; Einwilligungstext erklärt den Datenzugriff (liest Tools, ändert nur nach Bestätigung, Journal/Notizen nur mit Erlaubnis).
- Tests: Unit (Schalter verstecken/blockieren Tools, Prüfung beim Bestätigen), Postgres-Integration für alle vier Tools, App-Tests, iOS-Bundle, Ende-zu-Ende lokal.

## 11. Gesamtstand

V1 ist komplett gebaut (M1–M10 inkl. M8b Training). Alles liegt hinter `MENTOR_ENABLED` / `EXPO_PUBLIC_MENTOR_API_ENABLED` (aus), kein Anthropic-Konto, keine Migration in Production.

Offen vor einer Aktivierung:
2. Anthropic-Konto + AVV, Datenschutzerklärung um den KI Mentor ergänzen.
3. Migrationen (`20270120120000`, `…130000`, `…140000`) über Repo + CLI einspielen (kein SQL-Editor) und die angenommenen Tabellenstrukturen (habits, todos, goals, daily_planner_events, journal_entries, notes, affirmations, leitfragen_answers) prüfen.
4. Eval-Lauf (`npm run eval:mentor`) mit echtem Modell auf Staging bewerten, Prompt nachschärfen.
5. Test auf echten Geräten (Chat, Tastatur, Karten, Gedächtnis-Screen).
6. Interne Beta → kleine Gruppe → alle.

### M8b – erledigt (Training V2), 05.12.2026

- `main` (Training V2, Community, 1.0.11) in den Mentor-Branch gemergt; Mentor-Migrationen auf `20261208…` umnummeriert (nach allen bestehenden, kein `--include-all` nötig).
- `modules/mentor/tools/trainingActions.ts` nutzt die **Training-V2-Services** (gleiche Validierung, Ownership und Datenformen wie die App):
  - Lesen: `training.overview` (Pläne, Wochenziel, Gesamtwerte), `training.history`, `training.session_detail` (Übungen, Sätze, RIR, Notizen – z. B. Schmerzen/Verletzungen), `training.records` (Rekorde), `training.progress` (Konstanz/Volumen pro Woche in der User-Zeitzone), `training.exercise_progress` (Verlauf einer Übung – z. B. links/rechts vergleichen), `training.templates`.
  - Schreiben (mit Bestätigung): `training_template.activate` (Karte nennt den Plan, der archiviert wird), `training_plan.set_weekly_goal` (1–7 wie in Training V2).
  - **Bewusst nicht:** Einheiten loggen/ändern (Sessions sind unveränderlich und werden Satz für Satz in der App erfasst) und Löschen. Planinhalte bearbeiten kam mit P2 dazu (Abschnitt 12).
- Services werden erst bei Bedarf erzeugt.
- Tests: `tests/mentorTrainingActions.test.ts` (Mapping, Dauer ohne Schätzung, Notizen gekürzt, fremde/fehlende IDs, Zeitzone, Kartentexte, Wochenziel-Grenzen). Die Training-V2-Services selbst sind in `main` getestet; deren Postgres-Tests brauchen ein lokales Supabase und liefen hier nicht.

## 12. Ausbau ab 20.12.2026 (P0–P5)

Ziel: Der Mentor kommt in Grow Premium. Danach wird alles zusammen mit der Monetarisierung nach `claude/social-profile-dev` gemergt (Beta-User bleiben auf `main`).

| Schritt | Inhalt | Stand |
|---|---|---|
| P0 | `social-profile-dev` und Monetarisierung (`claude/great-fermat-a1iaqg`) in den Mentor-Branch holen, Mentor-Migrationen auf `20270120…` | erledigt |
| P1 | Premium-Sperre | erledigt |
| P2 | Mentor baut und ändert Trainingspläne (mit Bestätigung) | erledigt |
| P3 | Proaktives Wochenreview (nur Premium, wöchentlich, abschaltbar) | erledigt |
| P4 | Stufe 2: Streaming, KI-Chat-Titel, 👍/👎, Admin-Übersicht, wählbare Persona | erledigt |
| P5 | Ernährungstool andocken (sobald es fertig ist) | wartet |

### P1 – Premium-Sperre (erledigt)

- Entscheidung pro Nachricht über `monetizationService.isPremium(userId)` (Store-Abo, Testphase oder Admin-Freigabe).
- Env: `MENTOR_FREE_DAILY_LIMIT` (Default `0` = Mentor nur mit Premium) und `MENTOR_PREMIUM_DAILY_LIMIT` (Default `20`). `MENTOR_DAILY_MESSAGE_LIMIT` entfällt.
- Ohne Premium und mit Freilimit 0: `402 MENTOR_PREMIUM_REQUIRED` mit `details.upgrade_available: true`. Es wird nichts gespeichert und kein Kontingent verbraucht.
- Limit erreicht: weiter `429 MENTOR_DAILY_LIMIT_REACHED`, jetzt mit `details.upgrade_available` (nur bei Free `true`).
- `GET /v1/mentor/settings` liefert zusätzlich `tier`, `available` und `daily_limit`. `GET /v1/mentor/usage` liefert `tier` und `upgrade_available`.
- Alte Chats, Gedächtnis und offene Vorschläge bleiben ohne Premium erreichbar (eigene Daten, DSGVO). Gesperrt ist nur das Schreiben neuer Nachrichten.
- App: Ohne Premium zeigt der Mentor eine Paywall-Seite (`MentorPaywallView`) mit Link auf `/premium`. Nach der Rückkehr wird sofort neu geprüft. Im Chat führt das Banner bei `MENTOR_PREMIUM_REQUIRED` bzw. Upgrade-Hinweis zur Paywall.
- `MENTOR_IN_PREMIUM` (Paywall-Text) hängt jetzt an `EXPO_PUBLIC_MENTOR_API_ENABLED`: Die Paywall wirbt nur mit dem Mentor, wenn er im Build eingeschaltet ist (Apple 2.3.1/3.1.2).
- Tests: `apps/api/tests/mentor.test.ts` (Paywall, Free-Kontingent mit Upgrade, Premium-Limit ohne Upgrade), `features/mentor/services/mentorNormalizers.test.cjs`.

### P2 – Trainingspläne bauen und ändern (erledigt)

- Neue Datei `apps/api/src/modules/mentor/tools/trainingPlanActions.ts`, eingehängt in die Training-Tools. Alles läuft über die Training-V2-Services (`trainingPlanService.create/update`, `trainingExerciseService.list/lookup`): gleiche Validierung, Ownership und Revisionen wie in der App.
- Lesen: `training.plan_detail` (Einheiten, Übungen mit Namen, Zielsätze, `revision_id`, nächste Einheit) und `training.exercises` (Katalogsuche, Grow-Übungen und eigene).
- Schreiben, immer mit Bestätigung:
  - `training_plan.create`: Name, Kategorie (`gym`/`run`/`recovery`), Wochenziel 1–7, optional sofort starten. Die Karte nennt den Plan derselben Kategorie, der dann archiviert wird.
  - `training_plan.update`: kompletter neuer Plan mit der `revision_id` aus `plan_detail`. Hat sich der Plan seit dem Lesen geändert (zum Beispiel in der App), schlägt der Vorschlag mit `MENTOR_ACTION_CONFLICT` fehl, statt fremde Änderungen zu überschreiben. Die Karte listet die Änderungen auf (neue/entfernte Einheiten und Übungen, Sätze, Reihenfolge, Name).
- Die KI arbeitet mit einer kompakten Form (Einheiten → Übungen → Sätze). Das Backend baut daraus den Training-V2-Baum und übernimmt beim Ändern die Logical Keys gleicher Einheiten (gleiche Position und Art), Übungen (gleiche Übung) und Sätze (gleiche Position). Dadurch bleiben Zyklus-Position und Übungsverlauf am Plan.
- Übungen kommen bevorzugt aus dem Katalog. Neue Übungen legt der Plan-Service als private Übung an (gleiche Regeln wie in der App).
- Weiterhin nicht: Einheiten loggen oder ändern, Pläne löschen.
- Prompt `mentor-v1.4`: Vor einem Plan Ziel, Erfahrung, Tage, Equipment und Beschwerden klären; Gewichte nur aus dem Verlauf. Der falsche Hinweis, der Mentor könne Einheiten loggen, ist entfernt.
- Einwilligungstext nennt jetzt Trainingsdaten und Planvorschläge. Keine neue Version (`v1` bleibt), weil der Mentor noch nie live war.
- Tests: `tests/mentorTrainingActions.test.ts` (Baum, Keys, Kartentexte, Konflikte, unbekannte Übungen) und `tests/trainingPlans.integration.test.ts` (Anlegen und Ändern gegen Postgres über den echten Plan-Service, fremde Pläne und Übungen bleiben unsichtbar).
- Nebenbei repariert: Die Integrationstests `trainingPlans`, `trainingTemplates` und `trainingV2SessionCore` spielen jetzt die Kategorien-Migration `20261217120000` ein, `trainingPlans` auch `20261123180000_training_v2_plan_create_replay` (vorher 92 Fehler).

### P3 – Proaktives Wochenreview (erledigt)

- Einmal pro Woche (Standard Sonntag ab 18 Uhr, Zeitzone `MENTOR_QUOTA_TIME_ZONE`) bekommt jeder Premium-Nutzer ein kurzes Review seiner Woche als **neuen Chat** („Wochenreview 14.12.–20.12.2026“) plus Push „Dein Wochenreview ist da“. Ein Tipp auf den Push öffnet den Chat. Der Nutzer kann direkt antworten.
- Voraussetzungen: aktuelle Einwilligung, Schalter „Wochenreview“ an (Standard an, abschaltbar im Screen „Was der Mentor über mich weiß“), Mentor in den letzten 28 Tagen genutzt (keine Kosten für ruhende Accounts) und Grow Premium. Ohne Premium wird die Woche als `skipped` markiert, das Modell wird nicht aufgerufen.
- Inhalt: Der Mentor liest die letzten 7 Tage über seine Tools (Training, Gewohnheiten, To-dos, Ziele, Planer, Deep Work), nutzt Gedächtnis nur, wenn es an ist, und schreibt höchstens 250 Wörter: was gut lief, was nicht, ein bis zwei Schwerpunkte, eine Frage. **Nur lesen**: Die Tool-Session ist schreibgeschützt, Schreib-Tools werden weder angeboten noch ausgeführt. Prompt `mentor-v1.5`.
- Kosten: Tokens werden wie bei Chats in `mentor_usage_daily` erfasst, das Review verbraucht aber kein Tageskontingent. Kein automatischer Neuversuch bei Fehlern (Status `failed`), damit ein ausgefallener Anbieter keine Kostenschleife erzeugt.
- Technik: Ticker alle 10 Minuten in `server.ts`, nur mit `MENTOR_ENABLED=true` **und** eigenem Kill-Switch `MENTOR_WEEKLY_REVIEW_ENABLED=true` (Standard aus). Pro Tick höchstens `MENTOR_WEEKLY_REVIEW_BATCH` (20) Nutzer nacheinander. Bei 10-Minuten-Ticks von 18 bis 24 Uhr sind das rund 700 Reviews pro Sonntag. Bei mehr Premium-Nutzern den Batch erhöhen oder früher starten.
- Mehrere API-Instanzen: Die Zeile in `mentor_weekly_reviews` (Primärschlüssel Nutzer + Woche) ist der Claim. Nur die Instanz, deren Insert klappt, schreibt und bezahlt das Review.
- Push über die bestehenden Expo-Push-Tokens (Community-Push), Kanal `social`. Wer Push nicht erlaubt hat, findet das Review trotzdem in der Chatliste.
- Neue Migration `20270120150000_mentor_weekly_review.sql`: Spalte `mentor_settings.weekly_review_enabled`, Tabelle `mentor_weekly_reviews` (Backend-only, RLS ohne Client-Rechte, Cascade mit dem Account). Wie die anderen Mentor-Migrationen erst nach Freigabe einspielen.
- Env: `MENTOR_WEEKLY_REVIEW_ENABLED`, `MENTOR_WEEKLY_REVIEW_WEEKDAY` (1–7, 7 = Sonntag), `MENTOR_WEEKLY_REVIEW_HOUR` (0–23), `MENTOR_WEEKLY_REVIEW_BATCH`.
- Tests: `tests/mentorWeeklyReview.test.ts` (Zeitfenster, Premium, Claim, Fehler ohne Retry, Push, Gedächtnis-Schalter, kein paralleler Tick, schreibgeschützte Tools), `tests/mentorRepository.integration.test.ts` (Kandidaten, Claim unter Parallelität, Speichern ohne Kontingent, Rechte, Cascade), App: Push-Route.
- Nebenbei: Der wackelnde Paginierungstest in `mentorRepository.integration.test.ts` nutzt jetzt feste Zeitpunkte. Ursache war, dass zwei Nachrichten im Test in derselben Millisekunde entstanden.


### P4a – Streaming (erledigt)

- Die Antwort erscheint Wort für Wort statt nach mehreren Sekunden am Stück. „Dein Mentor denkt nach…“ bleibt nur, bis der erste Text kommt.
- Neue Route `POST /v1/mentor/messages/stream` (Server-Sent Events): `event: delta` mit `{ text }`, am Ende `event: done` mit genau dem Body von `POST /v1/mentor/messages`. Fehler vor dem ersten Text (Einwilligung, Paywall, Limit, Validierung) kommen als normales JSON mit Statuscode, spätere Fehler als `event: error`. Gespeichert wird wie bisher erst die fertige Antwort; ein Fehler mitten im Stream gibt das Kontingent zurück.
- Anthropic: `messages.stream` statt `create`, nur wenn ein Abnehmer für Text da ist. Tool-Runden laufen unverändert, Text aus späteren Runden wird mit Leerzeile angehängt. Der Mock streamt wortweise.
- App: `streamMentorMessage` nutzt `expo/fetch` (lesbarer Body auf iOS und Android). Antwortet ein älteres Backend auf die Stream-Route mit 404, fällt die App auf `POST /v1/mentor/messages` zurück. Die alte Route bleibt für bestehende Builds unverändert.
- Tests: `tests/anthropicMentorProvider.test.ts` (Streaming, Tool-Runden, Fallback), `tests/mentor.test.ts` (Deltas und done, JSON-Fehler vor dem Start, Fehler-Event mit Kontingent-Rückgabe, abgeschalteter Mentor), App: SSE-Parser.

### P4b – KI-Chat-Titel (erledigt)

- Neue Chats heißen zuerst wie die erste Zeile der Nachricht. Nach der ersten Antwort schlägt das kleine Modell (`MENTOR_MEMORY_MODEL`, dasselbe wie fürs Gedächtnis) im Hintergrund einen kurzen deutschen Titel vor (2–6 Wörter), z. B. „Kniebeuge-Technik“. Die Chatliste zeigt ihn beim nächsten Laden.
- Hat der Nutzer den Chat inzwischen selbst umbenannt, bleibt sein Titel: Das Update greift nur, solange noch der abgeleitete Titel drinsteht (`replaceDerivedTitle`).
- Kein Titel bei Krisensignal, bei späteren Nachrichten oder wenn das Modell ausfällt. Fehler blockieren den Chat nie, geloggt werden nur Metadaten. Modell-Text wird bereinigt (Anführungszeichen, Steuerzeichen, Punkt am Ende, höchstens 60 Zeichen).
- Kosten: ein Aufruf pro neuem Chat, Tokens landen in `mentor_usage_daily`, kein Tageskontingent. Mit dem Mock-Provider bleibt der abgeleitete Titel (keine Kosten lokal).
- Tests: `tests/mentorConversationTitler.test.ts`, `tests/mentor.test.ts` (Titel, Umbenennen gewinnt, Fehler), `tests/mentorRepository.integration.test.ts`.

### P4c – 👍/👎 auf Antworten (erledigt)

- Unter jeder gespeicherten Mentor-Antwort stehen zwei Daumen. Nochmal tippen nimmt die Bewertung zurück. Nach 👎 kann der Nutzer optional einen Grund wählen: Falsch, Nicht hilfreich, Ton passt nicht, Zu lang, Anderes. **Kein Freitext**, damit die Admin-Übersicht nur Zahlen zeigt und nie Chat-Inhalte.
- Route `PUT /v1/mentor/messages/:id/feedback` mit `{ rating: 'up' | 'down' | null, reason? }`. Nur eigene Assistant-Nachrichten, sonst 404 `MENTOR_MESSAGE_NOT_FOUND`. Nachrichten tragen jetzt `feedback: { rating, reason } | null`.
- Neue Migration `20270120160000_mentor_message_feedback.sql`: drei Spalten an `mentor_messages` (`feedback_rating` −1/1, `feedback_reason` aus fester Liste, `feedback_at`) mit CHECK-Regeln und Teilindex für die Auswertung. Rein additiv, erst nach Freigabe einspielen.
- App: optimistisch, bei Fehler zurück auf den alten Stand mit Hinweis.
- Tests: `tests/mentor.test.ts` (Setzen, Ändern, Löschen, fremde und Nutzer-Nachrichten, ungültige Werte), `tests/mentorRepository.integration.test.ts` (Postgres inkl. CHECK-Regeln), App: Normalizer.

### P4d – Admin-Übersicht (erledigt)

- Neue Kachel „KI Mentor“ im Admin/CEO-Dashboard (nur sichtbar mit `EXPO_PUBLIC_MENTOR_API_ENABLED=true`), Zeitraum 7, 30 oder 90 Tage.
- Zeigt: aktive Nutzer, Nutzer mit Einwilligung, Nachrichten gesamt und pro Tag, Input-/Output-Tokens (Grundlage für die Kostenrechnung), Anteil 👍, Gründe für 👎, Vorschläge nach Art (ausgeführt/gesamt), Wochenreviews (verschickt, übersprungen, fehlgeschlagen) und aktive Erinnerungen.
- **Datenschutz:** nur Summen. Die Route liefert weder Chat-Inhalte noch Titel, Erinnerungen oder Nutzer-IDs; der Test prüft das ausdrücklich.
- Route `GET /v1/admin/mentor/overview?days=7|30|90`, nur admin/ceo (Token-Rolle oder `profiles.role`, wie die anderen Admin-Routen). Sie existiert nur mit `MENTOR_ENABLED=true`, damit Production ohne Mentor-Migrationen keinen 500er liefern kann.
- Keine neue Migration.
- Tests: `tests/mentorAdmin.test.ts` (Rechte, Zeitraum, lückenlose Tagesreihe, keine IDs, Schalter aus), `tests/mentorRepository.integration.test.ts` (Summen gegen Postgres, keine Inhalte), App: `adminMentor.test.cjs`.

### P4e – Wählbare Persona (erledigt)

- Im Screen „Was der Mentor über mich weiß“ gibt es den Abschnitt „Stil deines Mentors“: **Ausgewogen** (Standard, wie bisher), **Klartext** (kurz, direkt, fordernd) und **Einfühlsam** (verständnisvoll, kleine Schritte).
- Der Stil ändert nur den Ton. Themen, Sicherheitsregeln, Krisenhilfe und das begründete Festhalten an der eigenen Position bleiben für alle gleich; der Stil-Abschnitt steht im Prompt nach den Regeln und wiederholt das ausdrücklich. „Ausgewogen“ erzeugt exakt den bisherigen Prompt.
- Gilt auch für das Wochenreview. Prompt `mentor-v1.6`.
- Neue Migration `20270120170000_mentor_persona.sql`: Spalte `mentor_settings.persona` (Standard `balanced`, CHECK auf die drei Werte). Rein additiv, erst nach Freigabe einspielen.
- API: `PATCH /v1/mentor/settings` nimmt `persona`, die Settings liefern `persona`.
- Tests: `tests/mentorReplyEngine.test.ts` (Prompt), `tests/mentor.test.ts` (Speichern, Nutzung, ungültige Werte), `tests/mentorWeeklyReview.test.ts`, `tests/mentorRepository.integration.test.ts` (Postgres inkl. CHECK), App: Normalizer.
