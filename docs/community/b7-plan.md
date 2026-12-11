# B7 – Notiz-Blase über dem Avatar

Stand: 11.12.2026 (Plan, Fragen offen) · Branch: `claude/peaceful-ritchie-yfm0zc`

## Ziel
In der „Momente“-Leiste im Chats-Tab steht über dem Avatar eine kleine Sprechblase mit einer kurzen Notiz, z. B. „Abendrunde?“. Das funktioniert wie die Notizen bei Instagram: ein kurzer Satz, der nach 24 Stunden verschwindet. Andere antworten darauf per Chat. Es kommt keine neue native Abhängigkeit dazu, alles geht per OTA-Update.

## Ausgangslage
- Die Momente-Leiste ist `StoryTray`. Sie zeigt „Dein Moment“ und dann die Personen, denen man folgt und die eine Story haben (`GET /v1/social/stories/tray`).
- Im Chat gibt es Freundschaften (gegenseitig) und Blockierungen. Antworten mit Zitat gibt es seit B2a.
- Für Texte gibt es den Wortfilter aus der Moderation (`moderationService`). Melden gibt es für Nachrichten, Stories und Beiträge.

## Entscheidungen (Vorschlag)

| Thema | Vorschlag |
|---|---|
| Inhalt | Nur Text und Emojis, **höchstens 60 Zeichen**, keine Links. Pro Person eine Notiz: eine neue ersetzt die alte |
| Dauer | **24 Stunden**, danach verschwindet die Notiz. Man kann sie vorher selbst löschen |
| Wer sieht sie | **Nur Freunde** (gegenseitig befreundet), nicht bei Blockierung. Kein eigener Schalter je Notiz |
| Eigene Notiz | Über „Dein Moment“ steht eine kleine Blase. Ohne Notiz steht dort „Notiz +“, mit Notiz der eigene Text. Antippen öffnet ein Blatt: Textfeld mit Zeichenzähler, „Teilen“, „Löschen“, Hinweis „Für deine Freunde · 24 Std. sichtbar“ |
| Notizen anderer | Die Blase steht über dem Avatar, lange Texte werden gekürzt. Auch Freunde **ohne Story** erscheinen in der Leiste, wenn sie eine Notiz haben; dann ohne Ring. Reihenfolge: zuerst ungesehene Stories, dann Notizen, die neuesten zuerst |
| Antippen einer Notiz | Ein Blatt zeigt Avatar, Name, die ganze Notiz und „vor 2 Std.“. Darunter ein Antwortfeld. Senden schreibt eine **Chatnachricht mit Zitat der Notiz** in den Direktchat; gibt es den noch nicht, wird er angelegt. „Melden“ steht im Blatt. Antippen des Avatars öffnet wie bisher die Story |
| Benachrichtigung | **Kein Push** für neue Notizen (wie bei Instagram). Eine Antwort ist eine normale Chatnachricht mit dem üblichen Push |
| Moderation | Wortfilter beim Speichern; ein gesperrtes Wort wird mit Hinweis abgelehnt. Melden landet im Admin-Dashboard mit Notiztext und Profil. Admins können Notizen entfernen |
| Ort | **Nur im Chats-Tab.** Die Momente-Leiste im Feed bleibt ohne Notizen |
| Alte App-Versionen | Sehen keine Notizen. Eine Antwort auf eine Notiz erscheint bei ihnen als normale Nachricht mit dem Text der Antwort |

## Technik
- **Migration** (additiv) mit Rückbau-Skript:
  - Tabelle `community_notes` (Person, Text ≤ 60, angelegt, läuft ab, entfernt von Admin). Eine aktive Notiz pro Person. RLS an, nur das Backend hat Zugriff.
  - Funktion zum Setzen/Ersetzen mit Ratenlimit (z. B. 10 pro Stunde) und zum Löschen.
  - Antworten: Nachrichtenart `note_reply` mit gespeichertem Notiztext im Zitat (`community_message_note_quotes`). `body` ist der Antworttext, so funktionieren Chatliste, Push und alte Builds ohne Sonderfall. Gleiche Prüfungen wie beim Text (Freundschaft, Blockierung, Sperre).
  - Melde-Ziel `note` mit Snapshot des Texts.
- **API:**
  - `GET /v1/community/notes` → `{ mine, notes: [{ id, user: { id, username, avatar_url }, text, created_at, expires_at }] }`. Nur Freunde, keine Blockierten, nur nicht abgelaufene.
  - `PUT /v1/community/notes/me` `{ text }` und `DELETE /v1/community/notes/me`.
  - `POST /v1/community/notes/:id/reply` `{ client_message_id, body }` → `{ conversation_id, message }`.
  - Melden über den bestehenden Melde-Endpunkt mit `target_type: 'note'`.
  - Nachrichten liefern zusätzlich `note: { text }` (additiv) für das Zitat.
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

## Fragen
1. **Wer sieht die Notiz:** nur **Freunde** (empfohlen, passt zum Chat) oder alle, die dir folgen?
2. **60 Zeichen und 24 Stunden**: passt das?
3. Antworten auf eine Notiz als **Chatnachricht mit Zitat** im Direktchat, wie bei Instagram: einverstanden?
4. Zusätzlich ein **Herz** (Like) auf Notizen, wie bei Instagram, oder nur Antworten (empfohlen, weniger Aufwand)?
5. Notizen **nur im Chats-Tab** (empfohlen) oder auch in der Momente-Leiste im Feed?
