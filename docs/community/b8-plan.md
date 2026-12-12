# B8 – Nachrichten von allen als Nachrichtenanfrage

Stand: 12.12.2026 (umgesetzt, wartet auf Abnahme) · Branch: `claude/peaceful-ritchie-yfm0zc`

## Ziel
Jede Person darf dir schreiben. Wer nicht mit dir befreundet ist, landet zuerst in den **Nachrichtenanfragen**, wo du annimmst, löschst, blockierst oder meldest. Eine neue Einstellung **„Wer darf mir schreiben: Alle / Leute, denen ich folge / Nur Freunde“** legt fest, wer das darf. Standard ist „Alle“ (Entscheidung vom 09.12.).

## Ausgangslage
- Nachrichtenanfragen gibt es seit S18b, aber **nur über Story-Antworten** (`community_open_story_request`). Neue Chats (`POST /v1/community/conversations/direct`) gehen nur unter Freunden.
- Solange eine Anfrage offen ist, kann die Person, die schreibt, nichts weiter schicken. Nur Story-Antworten gehen noch.
- Die Empfängerin bzw. der Empfänger sieht die Anfrage-Leiste „… möchte dir schreiben“ mit Blockieren, Löschen und Annehmen. Für offene Anfragen gibt es schon einen Push.
- Lesebestätigung, „tippt …“ und der Online-Status sind bei offenen Anfragen schon aus (B1).
- Im Profil steht der Knopf „Nachricht“ nur bei Freunden. „Neuer Chat“ führt zur Freundesliste.
- Grow kennt kein Alter. Der Schutz läuft deshalb über Einstellung, Limits, Blockieren und Melden.

## Entscheidungen

| Thema | Entscheidung |
|---|---|
| Einstellung | „Wer darf mir schreiben“: **Alle** (Standard) · **Leute, denen ich folge** · **Nur Freunde**. Sie steht in den Profil-Einstellungen in der Karte „Chat-Privatsphäre“ (bei Online-Status und Lesebestätigungen). Freunde dürfen immer schreiben. Bestehende Chats bleiben, wie sie sind |
| Wer folgt, landet direkt | Folgst du der Person, landet ihre Nachricht **direkt in Chats**, nicht in den Anfragen (wie bei Instagram). Alle anderen landen in den Anfragen |
| Was vor dem Annehmen geht | **Nur Text**, also keine Fotos, Sprachnachrichten oder GIFs. Höchstens **3 Nachrichten**, bis die andere Person annimmt. Links sind im Chat ohnehin nicht antippbar |
| Limit | Höchstens **20 neue Anfragen pro Tag** pro Person, damit niemand massenhaft fremde Leute anschreibt |
| Nach „Löschen“ | Die Person, die geschrieben hat, erfährt nichts. Bei ihr steht die Nachricht als gesendet. Eine **neue Anfrage** an dieselbe Person geht **erst nach 30 Tagen** wieder. Wer blockiert wird, kann gar nicht mehr schreiben (wie bisher) |
| Wenn Schreiben nicht erlaubt ist | Der Knopf „Nachricht“ fehlt im Profil. Erlaubt die Einstellung es nicht mehr, steht im offenen Chat „@name nimmt gerade keine Nachrichten an.“ Der Grund (Einstellung, Block, Limit) wird nicht genannt |
| Einstieg | Knopf „**Nachricht**“ im Profil auch bei Nicht-Freunden, wenn es erlaubt ist. „Neuer Chat“ öffnet wie bei Instagram die Seite **„Neue Nachricht“**: Suchfeld „An:“, darunter „Neue Gruppe“ und die Freunde als Vorschläge. Ab 3 Zeichen werden alle Benutzernamen durchsucht (Freunde zuerst). Wer keine Nachrichten annimmt, steht ausgegraut mit „Nimmt keine Nachrichten an“ in der Liste |
| Anzeige bei der Person, die schreibt | Über dem Eingabefeld steht „Anfrage gesendet · @name sieht deine Nachricht, sobald die Anfrage angenommen ist.“ Nach 3 Nachrichten ist das Eingabefeld gesperrt, bis angenommen wird |
| Push | Wie bisher **ein** Push „@name möchte dir schreiben“ für die erste Nachricht einer Anfrage. Weitere Nachrichten in der offenen Anfrage pushen nicht |
| Story-Antworten | Behalten ihre eigene Einstellung „Story-Antworten von“. Die neue Einstellung gilt für normale Nachrichten. Die 30-Tage-Sperre nach „Löschen“ gilt auch für Story-Antworten, sonst ließe sie sich darüber umgehen |
| Zurückschreiben | Schreibt die angefragte Person selbst (z. B. über „Neue Nachricht“), gilt die Anfrage als angenommen |

## Technik
- **Migration** (additiv) mit Rückbau-Skript:
  - `community_user_settings.message_permission` (`everyone` | `following` | `friends`), Standard `everyone`. Sie steht damit in derselben Tabelle wie Online-Status und Lesebestätigungen.
  - Neue Funktion `community_open_message_request(user, other)` prüft:
    - Block.
    - Einstellung der Empfängerin bzw. des Empfängers.
    - Wer bereits gefolgt wird, landet direkt in einem angenommenen Chat.
    - Limit von 20 Anfragen pro Tag (`GRRLM`).
    - Sperre von 30 Tagen nach „Löschen“.
  - Neue Spalte `conversations.request_started_at`: Ab dann zählen die 3 Nachrichten und das Tageslimit. Für die 30-Tage-Sperre reicht `request_updated_at` (Zeitpunkt des Löschens).
  - `community_send_message` wird ersetzt (gleiche Signatur): Die Person, die die Anfrage gestellt hat, darf in ihrer offenen Anfrage bis zu 3 Text-Nachrichten schicken. Für Freunde und angenommene Chats bleibt die Prüfung genau wie bisher.
  - Fotos, Sprachnachrichten und GIFs bleiben bei offenen Anfragen gesperrt. Dort ändert sich nichts.
- **API:**
  - `POST /v1/community/conversations/direct` legt für Nicht-Freunde, wo erlaubt, eine Anfrage an statt `NOT_FRIENDS` zu liefern. Alte Builds rufen den Endpunkt nur für Freunde auf, für sie ändert sich nichts.
  - Ist Schreiben nicht erlaubt, kommt der neue Fehler `MESSAGES_NOT_ALLOWED` (403).
  - `GET`/`PATCH /v1/community/settings` bekommen zusätzlich `message_permission`.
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

## Antworten (12.12.)
1. Ja: Wem du folgst, landet direkt in den Chats.
2. 3 Nachrichten vor dem Annehmen sind gut.
3. Zum Tageslimit gab es keine Antwort, umgesetzt sind die vorgeschlagenen 20 Anfragen pro Tag.
4. Nach „Löschen“ gilt eine Sperre von 30 Tagen.
5. „Neuer Chat“ funktioniert wie bei Instagram.

## Stand B8
- **Backend:**
  - Migration `20261226120000_community_message_permission.sql` mit Rückbau `docs/community/rollback_community_message_permission.sql`. Der Rückbau läuft vor dem von B7.
  - Neue Funktionen: `community_message_access`, `community_request_text_count` und `community_open_message_request` (hinter `POST /v1/community/conversations/direct`).
  - Ersetzt mit gleicher Signatur: `community_send_message`, `community_send_story_reply` und `community_open_story_request`.
  - Neue Fehler: `MESSAGES_NOT_ALLOWED` (403) und `MESSAGE_REQUEST_LIMIT` (403). Für das Tageslimit kommt `RATE_LIMITED`.
  - `can_message` in Profil und Suche, `request.remaining`/`request.closed` bei eigenen Anfragen.
  - Push: nur für die erste Nachricht einer Anfrage, nie in eine gelöschte Anfrage.
- **App:**
  - Seite „Neue Nachricht“.
  - Knopf „Nachricht“ nach `can_message`.
  - Im Chat der Hinweis „Anfrage gesendet … Noch N Nachrichten möglich.“; danach ist das Eingabefeld gesperrt mit „Du kannst weiterschreiben, sobald @name deine Anfrage annimmt.“. Ist die Anfrage zu, steht dort „@name nimmt gerade keine Nachrichten an.“.
  - In offenen Anfragen gibt es kein „+“-Menü, keine Sprachnachricht, kein GIF und kein Planen.
  - Einstellung „Wer darf mir schreiben“ in der Karte „Chats“.
  - Texte in der Anfrage-Leiste und auf der Anfragen-Seite angepasst.
  - Die Auswahlknöpfe in „Privatsphäre“ brechen jetzt in zwei Zeilen um, statt „Denen ich f…“ abzuschneiden.
- **Tests:**
  - API: Unit 1340 grün; Integration Community/Social 245 grün (8 neue für B8, zwei S18b-Tests an das neue Verhalten angepasst).
  - App: 1213 grün.
- **Reihenfolge beim Ausrollen:** Migration → Backend → OTA-Update. Alte App-Versionen rufen `/conversations/direct` nur für Freunde auf und sehen deshalb keinen Unterschied. Bei offenen Anfragen dürfen sie jetzt auch Text schicken, die Grenze von 3 Nachrichten prüft der Server.

## Manuell testen
1. Konto A sucht unter „Neue Nachricht“ Konto B (nicht befreundet) und schreibt. Bei B: Push „Neue Nachrichtenanfrage“, der Chat steht nur unter „Nachrichtenanfragen“.
2. A schreibt noch zweimal: kein weiterer Push. Danach ist das Eingabefeld gesperrt.
3. B nimmt an: Beide chatten normal, ohne befreundet zu sein.
4. Neues Paar: B löscht die Anfrage. A sieht weiter „Anfrage gesendet“ und bekommt keinen Hinweis. B bekommt nichts mehr, auch keine Story-Antworten in die Anfrage, bis 30 Tage um sind.
5. B stellt „Denen ich folge“ ein: Fremde sehen bei B keinen Knopf „Nachricht“. Folgt B Konto C, landet C direkt in den Chats.
6. B stellt „Nur Freunde“ ein: Eine offene Anfrage zeigt bei A „@B nimmt gerade keine Nachrichten an.“.
7. Mehr als 20 neue Anfragen an einem Tag: Hinweis „Zu viele Anfragen“.

## Was du für B8 tun musst
Nur die Migration vor dem Backend-Update einspielen. Es braucht keine neuen Schlüssel oder Einstellungen.

## Fragen (beantwortet)
1. **Folgen:** Soll eine Nachricht von jemandem, dem du folgst, direkt in Chats landen statt in den Anfragen (wie bei Instagram)?
2. **Vor dem Annehmen:** Passen „nur Text, höchstens 3 Nachrichten“, oder soll es nur **eine** Nachricht sein (strenger) bzw. ohne Grenze?
3. **Limit:** Passen 20 neue Anfragen pro Tag?
4. **Nach „Löschen“:** 30 Tage Sperre für eine neue Anfrage, oder darf sofort neu geschrieben werden (wie bisher bei Story-Antworten)?
5. **„Neuer Chat“:** Soll man dort alle Personen suchen können (Freunde zuerst), oder bleibt „Neuer Chat“ bei Freunden und Fremde schreibt man nur über deren Profil an?
