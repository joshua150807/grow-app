# B7 – Notiz-Blase über dem Avatar

Stand: 12.12.2026 (umgesetzt, wartet auf Abnahme) · Branch: `claude/peaceful-ritchie-yfm0zc`

## Ziel
In der „Momente“-Leiste im Chats-Tab steht über dem Avatar eine kleine Sprechblase mit einer kurzen Notiz, z. B. „Abendrunde?“. Das funktioniert wie die Notizen bei Instagram: ein kurzer Satz, der nach 24 Stunden verschwindet. Andere antworten darauf per Chat. Es kommt keine neue native Abhängigkeit dazu, alles geht per OTA-Update.

## Ausgangslage
- Die Momente-Leiste ist `StoryTray`. Sie zeigt „Dein Moment“ und dann die Personen, denen man folgt und die eine Story haben (`GET /v1/social/stories/tray`).
- Im Chat gibt es Freundschaften (gegenseitig) und Blockierungen. Antworten mit Zitat gibt es seit B2a.
- Für Texte gibt es den Wortfilter aus der Moderation (`moderationService`). Melden gibt es für Nachrichten, Stories und Beiträge.

## Entscheidungen

| Thema | Entscheidung |
|---|---|
| Inhalt | Nur Text und Emojis, **höchstens 60 Zeichen**, keine Links. Pro Person eine Notiz: eine neue ersetzt die alte |
| Dauer | **24 Stunden**, danach verschwindet die Notiz. Man kann sie vorher selbst löschen |
| Wer sieht sie | **Nur Freunde** (gegenseitig befreundet), nicht bei Blockierung. Kein eigener Schalter je Notiz |
| Eigene Notiz | Über „Dein Moment“ steht eine kleine Blase. Ohne Notiz steht dort „Notiz +“, mit Notiz der eigene Text. Antippen öffnet ein Blatt: Textfeld mit Zeichenzähler, „Teilen“, „Löschen“, Hinweis „Für deine Freunde · 24 Std. sichtbar“ |
| Notizen anderer | Die Blase steht über dem Avatar, lange Texte werden gekürzt. Auch Freunde **ohne Story** erscheinen in der Leiste, wenn sie eine Notiz haben; dann ohne Ring. Reihenfolge: zuerst ungesehene Stories, dann Notizen, die neuesten zuerst |
| Antippen einer Notiz | Ein Blatt zeigt Avatar, Name, die ganze Notiz und „vor 2 Std.“. Darunter ein Antwortfeld. Senden schreibt eine **Chatnachricht mit Zitat der Notiz** in den Direktchat; gibt es den noch nicht, wird er angelegt. „Melden“ steht im Blatt. Antippen des Avatars öffnet wie bisher die Story |
| Herz | Freunde können eine Notiz mit einem Herz markieren. Nur die Person, die die Notiz geschrieben hat, sieht Anzahl und Namen (wie bei Instagram) |
| Benachrichtigung | **Kein Push** für neue Notizen (wie bei Instagram). Ein Herz pusht „@name gefällt deine Notiz.“, pro Person und Notiz nur einmal (Herz weg und wieder dran pusht nicht erneut). Eine Antwort pusht „Antwort auf deine Notiz: …“ |
| Moderation | Wortfilter beim Speichern; ein gesperrtes Wort wird mit Hinweis abgelehnt. Melden landet im Admin-Dashboard mit Notiztext und Profil. Admins können Notizen entfernen |
| Ort | **Nur im Chats-Tab.** Die Momente-Leiste im Feed bleibt ohne Notizen |
| Alte App-Versionen | Sehen keine Notizen. Eine Antwort auf eine Notiz erscheint bei ihnen als normale Nachricht mit dem Text der Antwort |

## Technik
- **Migration** (additiv) mit Rückbau-Skript:
  - Tabelle `community_notes` (Person, Text ≤ 60, angelegt, läuft ab, entfernt von Admin). Eine aktive Notiz pro Person. RLS an, nur das Backend hat Zugriff.
  - Funktion zum Setzen/Ersetzen mit Ratenlimit (z. B. 10 pro Stunde) und zum Löschen.
  - Herzen: `community_note_likes` (ein zurückgenommenes Herz bleibt als Zeile mit `liked = false`, damit es nur einmal pusht).
  - Antworten: eine normale **Textnachricht** plus Zitat der Notiz (`community_message_note_quotes`, Notiztext wie zum Zeitpunkt der Antwort). So funktionieren Chatliste, Push, Bearbeiten, Weiterleiten und alte Builds ohne Sonderfall. Gleiche Prüfungen wie beim Text (Freundschaft, Blockierung, Sperre).
  - Melde-Ziel `note` mit Snapshot des Texts.
- **API:**
  - `GET /v1/community/notes` → `{ mine, notes: [{ id, user: { id, username, avatar_url }, text, created_at, expires_at }] }`. Nur Freunde, keine Blockierten, nur nicht abgelaufene.
  - Die eigene Notiz (`mine`) hat zusätzlich `like_count` und `likers`; fremde Notizen nur `liked_by_me`.
  - `PUT /v1/community/notes/me` `{ text }` und `DELETE /v1/community/notes/me`.
  - `PUT /v1/community/notes/:id/like` `{ liked }`.
  - `POST /v1/community/notes/:id/reply` `{ client_message_id, body }` → `{ conversation_id, message_id, inserted }`.
  - Melden über den bestehenden Melde-Endpunkt mit `target_type: 'note'`.
  - Nachrichten liefern zusätzlich `note: { user_id, body }` (additiv) für das Zitat.
- **App:**
  - Neue Komponente `NoteBubble` über dem Avatar in `StoryTray`, nur mit `showNotes` (Chats-Tab).
  - Die Leiste lädt Notizen zusammen mit den Stories und führt beide Listen zusammen.
  - Blätter „Deine Notiz“ und „Notiz ansehen / antworten“.
  - Im Chat zeigt die Antwort oben das Zitat „Antwort auf deine Notiz: …“.
  - Admin-Meldungskarte für Notizen.
- **Tests:**
  - Unit: Schemas (60 Zeichen, keine Links), Wortfilter, Routen, Ratenlimit, Melde-Snapshot.
  - Integration gegen Postgres 16: nur Freunde sehen die Notiz, Blockierung, Ablauf nach 24 Std., Ersetzen, Antwort legt Direktchat an, Melden und Entfernen, Sperre für App-Clients, Rückbau.
  - App-Tests: Normalizer und Zusammenführen von Stories und Notizen.
  - Screenshots in der Web-Vorschau.

## Antworten (11.12.)
1. Nur Freunde sehen die Notiz.
2. 60 Zeichen und 24 Stunden passen.
3. Antworten als Chatnachricht mit Zitat im Direktchat.
4. Beides: Herz und Antworten.
5. Wie bei Instagram: nur im Chats-Tab (die Momente-Leiste im Feed bleibt ohne Notizen).

## Stand B7
- **Backend:**
  - Migration `20261225120000_community_notes.sql` mit Rückbau `docs/community/rollback_community_notes.sql`. Der Rückbau läuft vor dem von B6.
  - `noteService.ts`/`noteRepository.ts`: Liste, Setzen (Wortfilter, keine Links), Löschen, Herz, Antwort, Melden, Entfernen durch Admins.
  - Routen unter `/v1/community/notes`. Push für Herzen und Antworten. Melde-Ziel `note` (mit Notiztext im Snapshot, „Inhalt entfernen“ im Admin-Dashboard).
- **App:**
  - Momente-Leiste im Chats-Tab: Notiz-Blasen über den Avataren, „Notiz +“ über dem eigenen Avatar. Freunde nur mit Notiz stehen ohne Story-Ring in der Leiste. Ist Social aus, zeigt die Leiste nur die Notizen.
  - Blatt „Deine Notiz“: schreiben mit Zähler, teilen, löschen, Herzen mit Namen.
  - Blatt für Notizen von Freunden: Herz, „Moment ansehen“ (wenn es eine Story gibt), Antworten, Melden.
  - Im Chat steht über der Antwort „Antwort auf deine Notiz“ bzw. „Du hast auf die Notiz geantwortet“ mit dem Notiztext.
  - Push „gefällt deine Notiz“ öffnet den Chats-Tab.
- **Tests:**
  - API: Unit 1337 grün; Integration Community/Social 237 grün (9 neue für Notizen).
  - App: 1211 grün.
- **Reihenfolge beim Ausrollen:** Migration → Backend → OTA-Update. Alles additiv, alte App-Versionen laufen weiter.

## Manuell testen
1. „Notiz +“ antippen, „Abendrunde?“ teilen: Die Blase steht über dem eigenen Avatar.
2. Mit einem befreundeten Konto: Die Notiz erscheint über dessen Avatar (auch ohne Story). Ein nicht befreundetes Konto sieht sie nicht.
3. Herz geben: Push „@name gefällt deine Notiz.“ Im eigenen Blatt stehen „1 Herz“ und der Name. Herz weg und wieder dran pusht nicht noch einmal.
4. Antworten: Die Antwort steht im Direktchat mit Zitat. Push „Antwort auf deine Notiz: …“.
5. Neue Notiz teilen: Die alte verschwindet, alte Antworten behalten ihr Zitat.
6. „www.…“ oder ein gesperrtes Wort: Es kommt der Hinweis, dass Links und bestimmte Wörter nicht erlaubt sind.
7. Notiz melden, dann im Admin-Dashboard „Inhalt entfernen“: Die Notiz ist für alle weg.
8. Nach 24 Stunden ist die Notiz verschwunden.

## Was du für B7 tun musst
Nur die Migration vor dem Backend-Update einspielen. Es braucht keine neuen Schlüssel oder Einstellungen.

## Fragen (beantwortet)
1. **Wer sieht die Notiz:** nur **Freunde** (empfohlen, passt zum Chat) oder alle, die dir folgen?
2. **60 Zeichen und 24 Stunden**: passt das?
3. Antworten auf eine Notiz als **Chatnachricht mit Zitat** im Direktchat, wie bei Instagram: einverstanden?
4. Zusätzlich ein **Herz** (Like) auf Notizen, wie bei Instagram, oder nur Antworten (empfohlen, weniger Aufwand)?
5. Notizen **nur im Chats-Tab** (empfohlen) oder auch in der Momente-Leiste im Feed?
