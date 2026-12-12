# B8 – Nachrichten von allen als Nachrichtenanfrage

Stand: 12.12.2026 (Plan, Fragen offen) · Branch: `claude/peaceful-ritchie-yfm0zc`

## Ziel
Jede Person darf dir schreiben. Wer nicht mit dir befreundet ist, landet zuerst in den **Nachrichtenanfragen**, wo du annimmst, löschst, blockierst oder meldest. Eine neue Einstellung **„Wer darf mir schreiben: Alle / Leute, denen ich folge / Nur Freunde“** legt fest, wer das darf. Standard ist „Alle“ (Entscheidung vom 09.12.).

## Ausgangslage
- Nachrichtenanfragen gibt es seit S18b, aber **nur über Story-Antworten** (`community_open_story_request`). Neue Chats (`POST /v1/community/conversations/direct`) gehen nur unter Freunden.
- Solange eine Anfrage offen ist, kann die Person, die schreibt, nichts weiter schicken. Nur Story-Antworten gehen noch.
- Die Empfängerin bzw. der Empfänger sieht die Anfrage-Leiste „… möchte dir schreiben“ mit Blockieren, Löschen und Annehmen. Für offene Anfragen gibt es schon einen Push.
- Lesebestätigung, „tippt …“ und der Online-Status sind bei offenen Anfragen schon aus (B1).
- Im Profil steht der Knopf „Nachricht“ nur bei Freunden. „Neuer Chat“ führt zur Freundesliste.
- Grow kennt kein Alter. Der Schutz läuft deshalb über Einstellung, Limits, Blockieren und Melden.

## Entscheidungen (Vorschlag)

| Thema | Vorschlag |
|---|---|
| Einstellung | „Wer darf mir schreiben“: **Alle** (Standard) · **Leute, denen ich folge** · **Nur Freunde**. Sie steht in den Profil-Einstellungen in der Karte „Chat-Privatsphäre“ (bei Online-Status und Lesebestätigungen). Freunde dürfen immer schreiben. Bestehende Chats bleiben, wie sie sind |
| Wer folgt, landet direkt | Folgst du der Person, landet ihre Nachricht **direkt in Chats**, nicht in den Anfragen (wie bei Instagram). Alle anderen landen in den Anfragen |
| Was vor dem Annehmen geht | **Nur Text**, also keine Fotos, Sprachnachrichten oder GIFs. Höchstens **3 Nachrichten**, bis die andere Person annimmt. Links sind in Anfragen nicht antippbar |
| Limit | Höchstens **20 neue Anfragen pro Tag** pro Person, damit niemand massenhaft fremde Leute anschreibt |
| Nach „Löschen“ | Die Person, die geschrieben hat, erfährt nichts. Bei ihr steht die Nachricht als gesendet. Eine **neue Anfrage** an dieselbe Person geht **erst nach 30 Tagen** wieder. Wer blockiert wird, kann gar nicht mehr schreiben (wie bisher) |
| Wenn Schreiben nicht erlaubt ist | Der Knopf „Nachricht“ fehlt im Profil. Erlaubt die Einstellung es nicht mehr, steht im offenen Chat „@name nimmt gerade keine Nachrichten an.“ Der Grund (Einstellung, Block, Limit) wird nicht genannt |
| Einstieg | Knopf „**Nachricht**“ im Profil auch bei Nicht-Freunden, wenn es erlaubt ist. „Neuer Chat“ bekommt eine Suche über alle Personen (Freunde zuerst) |
| Anzeige bei der Person, die schreibt | Über dem Eingabefeld steht „Anfrage gesendet · @name sieht deine Nachricht, sobald die Anfrage angenommen ist.“ Nach 3 Nachrichten ist das Eingabefeld gesperrt, bis angenommen wird |
| Push | Wie bisher **ein** Push „@name möchte dir schreiben“ für die erste Nachricht einer Anfrage. Weitere Nachrichten in der offenen Anfrage pushen nicht |
| Story-Antworten | Behalten ihre eigene Einstellung „Story-Antworten von“. Die neue Einstellung gilt für normale Nachrichten |

## Technik
- **Migration** (additiv) mit Rückbau-Skript:
  - `social_profile_settings.message_permission` (`everyone` | `following` | `friends`), Standard `everyone`.
  - Neue Funktion `community_open_message_request(user, other)` prüft:
    - Block.
    - Einstellung der Empfängerin bzw. des Empfängers.
    - Wer bereits gefolgt wird, landet direkt in einem angenommenen Chat.
    - Limit von 20 Anfragen pro Tag (`GRRLM`).
    - Sperre von 30 Tagen nach „Löschen“.
  - Neue Spalte `conversations.request_declined_at` für die 30-Tage-Sperre.
  - `community_send_message` wird ersetzt (gleiche Signatur): Die Person, die die Anfrage gestellt hat, darf in ihrer offenen Anfrage bis zu 3 Text-Nachrichten schicken. Für Freunde und angenommene Chats bleibt die Prüfung genau wie bisher.
  - Fotos, Sprachnachrichten und GIFs bleiben bei offenen Anfragen gesperrt. Dort ändert sich nichts.
- **API:**
  - `POST /v1/community/conversations/direct` legt für Nicht-Freunde, wo erlaubt, eine Anfrage an statt `NOT_FRIENDS` zu liefern. Alte Builds rufen den Endpunkt nur für Freunde auf, für sie ändert sich nichts.
  - Ist Schreiben nicht erlaubt, kommt der neue Fehler `MESSAGES_NOT_ALLOWED` (403).
  - `PATCH /v1/social/me/settings` bekommt zusätzlich `message_permission`.
  - Profil und Suche liefern zusätzlich `can_message` (additiv).
  - Chats liefern zusätzlich `request.remaining` (wie viele Nachrichten noch gehen).
- **App:**
  - Auswahl in `ChatPrivacyCard`.
  - Knopf „Nachricht“ in `UserProfileScreen` nach `can_message`.
  - Personensuche in „Neuer Chat“.
  - Hinweis „Anfrage gesendet“ und Sperre nach 3 Nachrichten im Chat.
  - Links in Anfragen nicht antippbar.
  - Leerzustand der Anfragen-Seite: „Hier landen Nachrichten von Personen, die nicht deine Freunde sind.“
- **Tests:**
  - Unit: Schemas, Routen, Fehlerzuordnung.
  - Integration gegen Postgres 16: alle drei Einstellungen, direkter Chat bei Folgen, 3-Nachrichten-Grenze, Medien gesperrt, Tageslimit, 30-Tage-Sperre, Block, Annehmen, Rückbau.
  - App-Tests: Normalizer.
  - Screenshots in der Web-Vorschau.

## Ausrollen
Migration → Backend → OTA-Update. Alles additiv, alte App-Versionen laufen weiter.

## Fragen
1. **Folgen:** Soll eine Nachricht von jemandem, dem du folgst, direkt in Chats landen statt in den Anfragen (wie bei Instagram)?
2. **Vor dem Annehmen:** Passen „nur Text, höchstens 3 Nachrichten“, oder soll es nur **eine** Nachricht sein (strenger) bzw. ohne Grenze?
3. **Limit:** Passen 20 neue Anfragen pro Tag?
4. **Nach „Löschen“:** 30 Tage Sperre für eine neue Anfrage, oder darf sofort neu geschrieben werden (wie bisher bei Story-Antworten)?
5. **„Neuer Chat“:** Soll man dort alle Personen suchen können (Freunde zuerst), oder bleibt „Neuer Chat“ bei Freunden und Fremde schreibt man nur über deren Profil an?
