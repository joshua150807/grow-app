# Plan: „Brief an mich“ nach den Leitfragen

Status: umgesetzt (Backend, Migration `20261220120000_add_leitfragen_letters.sql`, App).
Entscheidungen: Zeitpunkte 3/6/12 Monate oder eigenes Datum; versiegelt wirklich unlesbar;
erst nach allen Bereichen; die KI liest den Brief nie.

Vor dem Release: Migration in Supabase ausführen, danach die Checkliste
„Backend-only-Tabellen“ in docs/architecture-security-review-notes.md beachten.

## Idee

Wer alle Leitfragen-Bereiche abgeschlossen hat, schreibt einen Brief an sich selbst.
Dann wählt man, wann der Brief ankommt. Bis dahin ist er versiegelt: Man kann ihn nicht lesen,
nur löschen. Am gewählten Tag kommt eine Benachrichtigung, und der Brief lässt sich öffnen.

## Ablauf in der App

1. **Einstieg:** Auf der Abschlussseite des letzten Bereichs gibt es statt „Zur Übersicht“ den Button
   „Brief an dich schreiben“. In der Übersicht steht nach Abschluss aller Bereiche eine Karte mit
   „Brief an dich“.
2. **Schreiben:** Ein eigener Screen im Leitfragen-Look. Er enthält ein großes Textfeld mit Diktat
   (derselbe Hook wie bei den Fragen) und ein paar Gedankenanstöße, z. B.:
   - „Was hoffst du, hast du bis dahin geschafft?“
   - „Was soll dein zukünftiges Ich nicht vergessen?“
3. **Zeitpunkt wählen:** 3 Monate, 6 Monate, 1 Jahr oder ein eigenes Datum (frühestens morgen, spätestens in 5 Jahren).
4. **Versiegeln:** Der Brief wird bestätigt und gespeichert. Danach zeigt die App nur noch
   „Dein Brief kommt am 13. Juni 2027“ und den Knopf „Brief löschen“.
5. **Ankunft:** Am Stichtag kommt um 9:00 Uhr eine Benachrichtigung: „Ein Brief von dir ist angekommen“.
   Tippen öffnet den Brief, natürlich hinter der Face-ID-Sperre der Leitfragen.
6. **Mehrere Briefe:** V1 erlaubt einen versiegelten Brief gleichzeitig. Wenn er angekommen ist, kann man einen neuen schreiben.

## Backend (`apps/api`, `/v1`)

Neue Tabelle `leitfragen_letters`, nur über das Backend erreichbar (Postgres über `getPgPool()`).
Die Supabase-Checkliste „Backend-only-Tabellen“ ist abzuarbeiten.

| Spalte | Typ | Hinweis |
|---|---|---|
| `id` | uuid | PK |
| `user_id` | uuid | FK `profiles.id`, `on delete cascade` |
| `body` | text | 1–10.000 Zeichen |
| `deliver_at` | timestamptz | Stichtag |
| `opened_at` | timestamptz null | erstes Öffnen nach dem Stichtag |
| `created_at` | timestamptz | |

- RLS ist an, und es gibt keine Policies für `anon` und `authenticated`. Nur das Backend liest und schreibt.
- Der Index `(user_id, deliver_at)` ist unique-partial für „nur ein versiegelter Brief“. Das prüft der Service.

Endpunkte (Zod-Validation, Ownership über `user.id`):

| Methode | Pfad | Antwort |
|---|---|---|
| `GET` | `/v1/leitfragen/letters` | Liste mit `id`, `deliver_at`, `opened_at`, `created_at` und `body` **nur wenn `deliver_at <= now()`** |
| `POST` | `/v1/leitfragen/letters` | `{ body, deliver_at, client_letter_id }` → 201; 409 bei bereits versiegeltem Brief |
| `POST` | `/v1/leitfragen/letters/:id/open` | setzt `opened_at`, liefert den Text; 404 wenn fremd oder noch versiegelt |
| `DELETE` | `/v1/leitfragen/letters/:id` | löscht (auch versiegelt) |

Wichtig: Das Versiegeln erzwingt der **Server**. Vor dem Stichtag gibt keine Antwort den Text heraus, auch nicht an die App.

## Benachrichtigung

Empfehlung für V1: eine **lokale Benachrichtigung** mit `expo-notifications`
(`scheduleNotificationAsync` mit Datums-Trigger). Gründe:

- Dafür braucht es keinen Push-Token. Push-Tokens registriert die App heute nur über Community,
  und das Backend schickt Pushes nur bei `COMMUNITY_ENABLED`.
- Es entsteht kein neuer Server-Job.

Grenzen und wie wir sie abfangen:

- Nach Neuinstallation oder auf einem neuen Gerät ist die lokale Benachrichtigung weg. Deshalb plant die App beim Öffnen der Leitfragen
  die Benachrichtigung anhand von `GET /letters` neu. Außerdem zeigt die Übersicht einen angekommenen Brief immer an,
  auch ohne Benachrichtigung.
- Ohne erteilte Mitteilungs-Erlaubnis gibt es nur den Hinweis in der App. Die Erlaubnis wird erst beim Versiegeln erfragt.

Später möglich (V2): Server-Push über den vorhandenen Dispatcher aus `scheduledMessageService` und `expoPushClient`.

## Datenschutz

- Briefe sind so sensibel wie die Antworten. Sie liegen hinter derselben Face-ID-Sperre.
- Der Text der Benachrichtigung enthält nie den Inhalt des Briefs.
- Account-Löschung löscht die Briefe über `on delete cascade`.
- Datenschutzerklärung um „Brief an mich“ ergänzen.

## Tests

- **API:**
  - Ohne Token gibt es 401.
  - Fremder Brief ergibt 404.
  - Vor dem Stichtag wird kein `body` ausgeliefert.
  - Ein zweiter versiegelter Brief ergibt 409.
  - Zod lehnt zu lange Texte und ein Datum außerhalb des erlaubten Bereichs ab.
- **Migration:** Integrationstest, dass `anon` und `authenticated` keinen Zugriff haben.
- **Mobile:** manuell
  - schreiben
  - versiegeln
  - Datum testweise auf +2 Minuten stellen
  - Benachrichtigung tippen, dann Face ID, dann den Brief öffnen

## Release

- **Mit dem Face-ID-Build:** `expo-notifications` ist schon im Build. Das Feature geht per EAS Update raus,
  sobald der Build mit `expo-local-authentication` installiert ist.
- **Für alte Builds:** Der Einstieg erscheint nur, wenn die API-Route erreichbar ist. Alte Builds sehen ihn nicht.

## Abweichungen vom Entwurf

- Fremdschlüssel auf `auth.users(id)` statt `profiles.id` (wie die anderen Backend-only-Tabellen).
- Zusätzlich `client_letter_id`: Ein erneuter Versuch nach Verbindungsabbruch speichert den Brief nicht doppelt.
- Server erlaubt ab 1 Minute Vorlauf (für Tests), die App bietet frühestens morgen 9:00 Uhr an.
