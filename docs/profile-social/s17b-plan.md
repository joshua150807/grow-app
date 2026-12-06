# S17b – Story-Editor wie Instagram: Plan

Stand 06.12.2026. Baut auf S12 (Text- und Emoji-Ebenen), S17d (Enge Freunde) und S20 (Erwähnungen) auf.

## Grundidee

Sticker bleiben **Daten, keine Pixel** (wie in S12): Die App zeichnet sie über Bild oder Video. Vorteile:
- Texte in Stickern lassen sich wie bisher per Wortfilter und KI prüfen.
- Umfragen und Fragen sind anklickbar.
- Erwähnungen öffnen das Profil.

Neue Ebenentypen in `stories.overlays` (jsonb, keine neue Spalte):

| Typ | Inhalt | Prüfung |
|---|---|---|
| `text` (erweitert) | + `align` (left/center/right) | Wortfilter + KI wie bisher |
| `time` | `label` „14:32“ (Regex `^\d{2}:\d{2}$`), `style` (digital/pill) | keine |
| `mention` | `user_id`, `username` | Server prüft `tag_permission` + Blocks (S20-Logik) |
| `poll` | `question` (≤ 80), `options` (genau 2, je ≤ 25) | Wortfilter + KI (Text) |
| `question` | `prompt` (≤ 80) | Wortfilter + KI (Text) |
| `drawing` | Striche: `color`, `width`, `tool` (pen/marker/neon), Punkte 0..1 auf 3 Stellen gerundet | keine automatische Prüfung (siehe Risiken) |

Limits pro Story:
- Höchstens 20 Ebenen (bisher 12).
- Je 1 Umfrage, 1 Frage und 1 Zeichnung.
- Höchstens 10 Erwähnungen.
- Zeichnung: höchstens 60 Striche und 3000 Punkte.

Alte App-Versionen werfen unbekannte Ebenentypen schon heute weg. Sie sehen die Story ohne die neuen Sticker und stürzen nicht ab. Alte Apps senden die neuen Typen nie, also bricht das `.strict()`-Schema sie nicht.

## Aufteilung in zwei Pakete

### S17b-1 – ohne nativen Build (per OTA), mit Migration
1. **Text verbessern:**
   - Ausrichtung links, mitte, rechts.
   - Größere Farbpalette.
   - Größe per Pinch gibt es schon (DraggableOverlay).
2. **Uhrzeit-Sticker:** Aktuelle Uhrzeit, tippen wechselt den Stil.
3. **Erwähnungs-Sticker „@name“:**
   - Suche wie in S20 (`/social/tags/search`).
   - Server prüft `tag_permission` und Blocks.
   - In einer Enge-Freunde-Story nur Personen auf der Liste (sonst 400).
   - Erwähnte Person bekommt Push „Neue Erwähnung“ und einen Aktivitätseintrag „hat dich in der Story erwähnt“.
   - Die erwähnte Person darf die Story sehen, auch ohne zu folgen (wie bei Beiträgen in S20).
   - Tippen im Viewer öffnet das Profil.
   - „Story teilen, in der ich erwähnt wurde“ kommt in S21.
4. **Umfrage-Sticker:**
   - Frage und 2 Antworten.
   - Zuschauer tippen eine Antwort an. Die Stimme gilt einmal und lässt sich nicht ändern.
   - **Ergebnisse sieht nur die Autorin/der Autor** (Founder-Entscheidung). Wer abstimmt, sieht nur „Abgestimmt ✓“ und die eigene Wahl, keine Prozente.
   - Abstimmen geht nur, solange die Story aktiv ist (24 h). In Highlights ist der Sticker nur Anzeige.
   - Autor sieht Zahlen pro Antwort und die Liste „wer hat was gewählt“ in der Zuschauerliste.
5. **Frage-Sticker:**
   - Zuschauer schreiben eine Antwort (≤ 200 Zeichen).
   - Jede Antwort geht durch Wortfilter und KI (Founder-Entscheidung), genau wie Kommentare: unauffällig → sichtbar; auffällig → `pending_review` in der Admin-Moderation (neuer `target_type: 'story_answer'`), bis jemand freigibt; abgelehnt → nie sichtbar.
   - Nur der Autor sieht die Antworten, mit Name, in der Zuschauerliste (Tab „Antworten“).
   - Höchstens 3 Antworten pro Person und Story, Rate-Limit.
6. **Viewer:** Sticker werden angezeigt und sind antippbar. Antippen eines Stickers pausiert die Story und löst kein „Weiter“ aus.

**Backend (S17b-1)**

Migration `20261216120000_social_story_stickers.sql`, additiv, backend-only (RLS an, für anon und authenticated gesperrt):
- `story_poll_votes(story_id → stories on delete cascade, voter_id, option smallint 0..1, created_at, PK(story_id, voter_id))`
- `story_question_answers(id, story_id → stories on delete cascade, author_id, body, status published/pending_review/rejected, moderation-Felder wie Kommentare, created_at)`, Index `(story_id, created_at)`
- `story_mentions(story_id → stories on delete cascade, user_id, created_at, PK)`, Index `(user_id, created_at)` für die Aktivität

Rollback `docs/profile-social/rollback_social_story_stickers.sql`: entfernt die drei Tabellen und die neuen Ebenen aus `stories.overlays`. Er läuft vor dem S17d-Rollback.

API (`/v1`, Zod, hinter `requireSocial` + `requireStories`):
- `POST /social/stories` nimmt die neuen Ebenen an. Erwähnungen werden geprüft und gespeichert, die Push-Benachrichtigungen gehen erst raus, wenn die Story veröffentlicht ist (bei `pending_review` nach Admin-Freigabe).
- Story-Antwort enthält für Zuschauer `my_poll_vote` und `my_answer_count`, für den Autor `poll_results { counts: [a, b], total }` und `answer_count`.
- `PUT /social/stories/:id/poll/vote` `{ option }` → `{ my_vote }`, 409, wenn schon abgestimmt
- `GET /social/stories/:id/poll/voters?cursor` (nur Autor)
- `POST /social/stories/:id/question/answers` `{ body, client_id }` → `{ status }`
- `GET /social/stories/:id/question/answers?cursor` (nur Autor; nur veröffentlichte Antworten)
- Admin: `story_answer` in Moderationsliste und Freigabe/Ablehnung
- Sichtbarkeit wie bei der Story selbst (Blocks, privat, Enge Freunde, `canSee`). Wer die Story nicht sehen darf, kann weder abstimmen noch antworten (404).

Tests:
- Unit: Schemas, Limits, nur Autor sieht Ergebnisse, Prüfung der Antworten, Enge-Freunde-Regel bei Erwähnungen.
- Integration: Tabellen gesperrt für App-Rollen, Cascade beim Löschen, Rollback und erneutes Anwenden.
- App: Normalizer, Hilfsfunktionen.

### S17b-2 – mit nativem Build
Neue native Module für den gesammelten Build:
- `react-native-svg`: Zeichnung.
- `react-native-view-shot`: Bild mit Stickern erzeugen.
- `expo-media-library`: Speichern in die Fotos.
- `expo-file-system`: Video herunterladen.

7. **Zeichnen:**
   - Werkzeuge Stift, Marker und Neon, mit Farbe und Dicke.
   - Rückgängig (Strich für Strich) und Alles löschen.
   - Gespeichert wird als Strichdaten, gezeichnet mit SVG im Editor und im Viewer.
8. **Speichern aufs Gerät, ohne Wasserzeichen** (Founder-Entscheidung):
   - **Foto-Story:** Bild mit allen Stickern als JPG in die Fotos, aus dem Editor (vor dem Teilen) und aus der eigenen Story im Viewer.
   - **Video-Story:** in V1 nur das Originalvideo ohne Sticker. Sticker in ein Video einzubrennen bräuchte Videobearbeitung auf dem Gerät (ffmpeg o. ä.), das ist zu schwer und zu riskant für den Release.
   - Nur eigene Stories lassen sich speichern.
9. Neue Berechtigungstexte (iOS „Fotos hinzufügen“, Android Media) kommen in `app.json`.

**Absicherung für OTA:** Die neuen Funktionen prüfen zur Laufzeit, ob das native Modul da ist. Fehlt es (alter Build mit neuem JS), sind Zeichnen und Speichern ausgeblendet und Zeichnungen werden im Viewer übersprungen, statt abzustürzen. Zusätzlich gilt `runtimeVersion: appVersion`: Der native Build braucht eine **neue App-Version**, sonst laufen OTA-Updates mit neuem nativen Code auf alte Builds.

## Reihenfolge

1. S17b-1 Backend: Migration, Schemas, Service, Routen, Admin, Tests. Dann Push zusammen mit der App.
2. S17b-1 App: Editor-Werkzeugleiste (Aa, Sticker-Fach mit Uhrzeit, @Erwähnung, Umfrage, Frage), Viewer-Interaktion, Zuschauerliste mit Tabs „Zuschauer“, „Umfrage“ und „Antworten“, Admin-Texte. Dann Push; du führst die Migration aus.
3. S17b-2: native Module eintragen, Zeichnen und Speichern mit Laufzeitprüfung. Der Code kommt per Push, testbar erst im gesammelten nativen Build.

## Risiken

- **Zeichnungen werden nicht automatisch geprüft** (nur Texte lassen sich prüfen, Bild und Video prüft die bestehende Medienprüfung, die Zeichnung liegt darüber). Melden funktioniert. Optional könnte die Admin-Ansicht die Story mit Ebenen zeigen; das kommt später, falls nötig.
- **Breaking-Window wie immer:** Nach dem Push und vor der Migration schlagen Story-Listen auf community-test fehl. Prod ist nicht betroffen.
- **Die Sticker-Texte laufen mit in der bestehenden Ebenenprüfung.** Auffällige Umfrage- oder Fragetexte halten die ganze Story an (`pending_review`), so wie Textebenen heute.

## Offene Fragen an den Founder

1. **Wer darf auf einen Frage-Sticker antworten?** Empfehlung: alle, die die Story sehen dürfen. Der Autor hat den Sticker bewusst gesetzt, die Einstellung „Story-Antworten“ gilt nur für Chat-Antworten.
2. **Push bei neuen Antworten auf eine Frage?** Empfehlung: kein Push, nur ein Eintrag in der Aktivität, gebündelt („3 neue Antworten auf deine Frage“).
3. **Umfrage: 2 Antworten fest oder 2–4 wählbar?** Empfehlung: 2 in V1, wie das Instagram-Original. Mehr Optionen sind später ohne Migration möglich.
4. **Video speichern ohne Sticker in V1 okay?** Empfehlung: ja.
