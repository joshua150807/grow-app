# Phase C – Challenges

Stand: 13.12.2026 (Antworten da, C1 umgesetzt) · Branch: `claude/peaceful-ritchie-yfm0zc`

## Ziel
Der dritte Community-Tab „Challenges“ (Designer-Entwürfe „Challenges“ und „Fortschritt“): Challenges ansehen, beitreten und erstellen, den eigenen und den gemeinsamen Fortschritt sehen (Heute und Verlauf), dazu ein Gruppenchat je Challenge mit Gruppeninfo. Alles geht ohne neue native Abhängigkeit per OTA-Update.

Grundsatz vom 09.12.: **Nur Challenges mit nachvollziehbarer Datenquelle, kein reines Selbst-Abhaken.**

## Welche Daten es schon gibt

| Quelle | Wie sie entsteht | Eignung |
|---|---|---|
| **Schritte** (`step_counts`, pro Tag) | Der Schrittzähler des Handys, die App schreibt den Tageswert | Gut. Aber die App schreibt die Tabelle heute selbst über Supabase, also lässt sich der Wert fälschen. Für Challenges braucht es deshalb eine Obergrenze pro Tag |
| **Deep Work** (`deep_work_sessions`) | Timer in der App, gespeichert über das Backend | Gut. Zählt abgeschlossene Fokus-Minuten |
| **Training** (`training_sessions`) | Abgeschlossene Trainingseinheiten aus dem Trainingsplan | Gut. Zählt beendete Einheiten |
| Gewohnheiten, Todos, Journal | Selbst abgehakt | **Nicht geeignet** (Selbst-Abhaken) |

Der Fortschritt wird immer **im Backend** aus diesen Tabellen berechnet. Die App schickt nie selbst „ich habe 10.000 Schritte“ an eine Challenge.

## Vorschlag

### Challenge-Arten zum Start
1. **Schritte:** Tagesziel (z. B. 8.000 Schritte) an jedem Tag der Challenge, oder eine Gesamtsumme (z. B. 100.000 in 7 Tagen).
2. **Deep Work:** Fokus-Minuten pro Tag oder insgesamt (z. B. 60 Min. am Tag).
3. **Training:** Anzahl Einheiten (z. B. 3 pro Woche).

Dauer 3 bis 30 Tage. Gezählt wird nur ab dem Beitritt und nur innerhalb der Laufzeit. Schritte über 50.000 an einem Tag zählen in Challenges nur als 50.000.

### Wer erstellt was
- **Grow-Challenges:** Admin/CEO legt sie im Dashboard an. Jeder kann beitreten. Sie erscheinen unter „Entdecken“.
- **Eigene Challenges:** Jeder kann eine Challenge anlegen und Freunde einladen (bis 20 Leute). Sie sind nicht öffentlich auffindbar, nur per Einladung.

### Ansicht
- **Tab „Challenges“:**
  - „Laufend“ (meine aktiven Challenges mit Fortschrittsring)
  - „Einladungen“
  - „Entdecken“ (Grow-Challenges)
  - „Abgeschlossen“
- **Challenge-Seite:**
  - Kopf mit Ziel, Zeitraum und „noch X Tage“
  - Mein Fortschritt **Heute** und **Verlauf** (Tagesbalken)
  - Rangliste der Teilnehmer
  - Knopf zum Gruppenchat
- **Gruppenchat** je Challenge, nutzt die bestehenden Gruppen:
  - Systemnachrichten wie „@anna hat das Tagesziel erreicht“
  - Gruppeninfo mit Teilnehmern, Verlassen und Melden

### Sicherheit
- Blockierte Personen können nicht eingeladen werden.
- Gesperrte Konten und Leute ohne angenommene Community-Regeln können nicht teilnehmen.
- Titel und Beschreibung laufen durch die Textprüfung wie Beiträge.
- Ratenlimits für Erstellen und Einladen.
- Melden geht wie bei Gruppen.

## Tickets
| Ticket | Inhalt |
|---|---|
| C1 | Backend-Fundament: Tabellen (Challenges, Teilnehmer, Einladungen), Fortschritt aus Schritten/Deep Work/Training, Endpunkte ansehen, beitreten, verlassen, erstellen, einladen. Integrationstests |
| C2 | App: Tab „Challenges“ (Laufend, Einladungen, Entdecken, Abgeschlossen), Challenge-Seite mit Heute/Verlauf und Rangliste, Erstellen in wenigen Schritten |
| C3 | Challenge-Gruppenchat und Gruppeninfo, Systemnachrichten zum Fortschritt, Push bei Einladung und Ziel erreicht |
| C4 | Abschluss und Ergebnis, ggf. Grow Points, Grow-Challenges im Admin-Dashboard anlegen, Melden |

Jedes Ticket wie bisher: Plan-Details, Umsetzung, Screenshots, Abnahme. Migrationen sind additiv mit Rückbau-Skript. Deploy-Reihenfolge wie immer: Migration → Backend → OTA.

## Fragen
1. **Arten:** Passen Schritte, Deep Work und Training zum Start? Fehlt eine, oder soll eine weg?
2. **Wer erstellt:** Grow-Challenges vom Admin plus eigene Challenges nur per Einladung unter Freunden? Oder sollen eigene Challenges auch öffentlich sein (dann braucht es Moderation)?
3. **Rangliste:** Soll es eine Rangliste mit Platz 1, 2, 3 geben, oder nur „wer hat das Ziel erreicht“ (eher miteinander statt gegeneinander)?
4. **Belohnung:** Grow Points für abgeschlossene Challenges? Wenn ja, nur bei Grow-Challenges, weil Schritte fälschbar sind?
5. **Gruppenchat:** Soll jede Challenge automatisch einen Gruppenchat bekommen, oder nur, wenn der Ersteller ihn einschaltet?

## Antworten (13.12.)
1. Schritte, Deep Work und Training passen.
2. Erstmal nur Grow-Challenges vom Admin und eigene Challenges per Einladung. Keine öffentlichen eigenen Challenges.
3. Rangliste ist beim Erstellen wählbar (an/aus).
4. Grow Points nur für abgeschlossene Grow-Challenges (C4).
5. Jede Challenge bekommt einen Gruppenchat, außer es gibt schon eine Gruppe mit genau diesen Personen; dann wird die verknüpft (C3).

## Stand C1 (umgesetzt 13.12.)
- **Migration** `20261229120000_community_challenges.sql`: Tabellen `community_challenges` und `community_challenge_participants` (nur Backend). Spalte `conversation_id` ist für C3 schon da. Rückbau: `rollback_community_challenges.sql` (vor dem B10-Rückbau).
- **Fortschritt** wird bei jeder Anfrage aus den echten Daten berechnet, nichts davon kommt von der App:
  - Schritte aus `step_counts`, höchstens 50.000 pro Tag.
  - Deep Work: volle Minuten aus `deep_work_sessions`, nach Ende der Sitzung dem Tag zugeordnet.
  - Training: abgeschlossene Einheiten aus `training_sessions_v2` ohne Ruhetage.
  - Gezählt wird ab dem Tag des Beitritts bis heute. Die Tage gelten in der Zeitzone der Challenge (die des Erstellers, sonst Europe/Berlin).
  - Wer austritt und wieder beitritt, behält seinen ersten Beitrittstag.
- **Ziele:**
  - Tagesziel: geschafft, wenn jeder Tag ab Beitritt erreicht ist. Ist ein vergangener Tag verpasst, setzt die API `missed`.
  - Gesamtziel: geschafft, sobald die Summe erreicht ist.
  - Erlaubte Bereiche:
    - Schritte: 1.000–50.000 am Tag oder 5.000–1,5 Mio. gesamt.
    - Deep Work: 5–600 Min. am Tag oder 30–18.000 gesamt.
    - Training: 1–3 am Tag oder 1–60 gesamt.
  - Dauer 3–30 Tage, Start heute oder bis zu 14 Tage später.
- **Rangliste:** Bei Tageszielen zählen zuerst die erreichten Tage, dann die Summe. Bei Gesamtzielen zählt die Summe. Gleichstand teilt sich den Platz. Ist die Rangliste aus, gibt es keine Plätze; wer fertig ist, steht oben.
- **API** (alle unter `/v1`, Community-Schalter und Login nötig):
  - `GET /community/challenges?view=active|invites|discover|done`
  - `POST /community/challenges` (eigene Challenge, 10/Std., höchstens 10 offene pro Person)
  - `GET /community/challenges/:id`: Challenge, mein Verlauf, Teilnehmer mit Fortschritt
  - `POST …/:id/join`, `…/leave`, `…/decline`
  - `POST …/:id/invite`: nur der Ersteller, nur Freunde, höchstens 20 Personen
- **Sicherheit:**
  - Eingeladen werden können nur Freunde ohne Block, mit angenommenen Regeln und ohne Sperre.
  - Wer nicht eingeladen ist oder abgelehnt hat, sieht eine eigene Challenge nicht (404).
  - Gesperrte Konten und Leute ohne angenommene Regeln können weder erstellen noch beitreten.
  - Blockierte Personen fehlen in der Teilnehmerliste.
- **Grow-Challenges** lassen sich in C1 nur direkt in der Datenbank anlegen; seit C4 legen Admin/CEO sie im Admin-Dashboard an ([C4](./c4-plan.md)).
- **Tests:** API-Unit 1364 grün (neu: Berechnung, Rangliste, Routen), Integration Community/Social 265 grün (neu: 9 Tests mit echten Schritten, Deep Work und Training).

### Manuell testen (nach C2 in der App, vorher per API)
1. Challenge mit einem Freund anlegen: Er sieht sie unter `view=invites`, ein Fremder bekommt 404.
2. Schritte am Handy sammeln: `GET /community/challenges/:id` zeigt sie unter `my_progress.today`.
3. Mehr als 50.000 Schritte an einem Tag zählen als 50.000.
4. Einen Tag verfehlen: `missed` wird `true`, die Rangliste rutscht entsprechend.

## Stand C2 (umgesetzt 13.12.)
Nur App, per OTA; kein neues natives Paket, keine Migration.
- **Community-Start:** dritter Tab „Challenges“ neben Chats und Feed. Der Stift oben öffnet dort „Neue Challenge“.
  - **Einladungen** mit Annehmen/Ablehnen direkt in der Karte.
  - **Laufend:** eigene Challenges mit Fortschrittsring (Prozent), „Heute 7.340 / 10.000 Schritte“, „Noch 4 Tage“, Teilnehmerzahl. Rechts oben der Link „Abgeschlossen“.
  - Knopf „Challenge erstellen“.
  - **Grow-Challenges** mit „Mitmachen“.
  - Kennt das Backend die Challenge-Routen noch nicht (404), steht dort „Challenges kommen bald“.
- **Challenge-Seite** (`/community/challenge/:id`):
  - Kopf mit Art (Grow/Privat), Ersteller, Ziel, Zeitraum, Restzeit, Teilnehmerzahl und der Quelle der Daten.
  - „Dein Fortschritt“: großer Ring, Heute-Wert, Hinweise „Heute geschafft“, „Einen Tag verpasst“ oder „Ziel erreicht“.
  - „Verlauf“: Balken pro Tag. Bei Tageszielen gibt es eine gestrichelte Ziellinie, erreichte Tage sind voll gold. Ab 11 Tagen stehen unter dem Diagramm nur Start und Ende.
  - „Rangliste“ (Plätze, Gleichstand teilt sich den Platz) oder „Teilnehmer“, wenn die Rangliste aus ist. Vor dem Start gibt es keine Plätze und keine Werte.
  - Aktionen: Annehmen/Ablehnen, Mitmachen/Wieder mitmachen, Verlassen (mit Nachfrage), „Freunde einladen“ (nur der Ersteller).
- **Neue Challenge** (`/community/challenge-create`):
  - Art wählen: Schritte, Deep Work oder Training.
  - Ziel „Jeden Tag“ oder „Insgesamt“, mit +/- und Vorschlägen innerhalb der erlaubten Bereiche.
  - Dauer 3/7/14/21/30 Tage. Start heute, morgen oder am nächsten Montag.
  - Name ist optional (Vorschlag als Platzhalter), Beschreibung, Schalter für die Rangliste.
  - Bis zu 19 Freunde einladen.
- **Freunde einladen** (`/community/challenge-invite/:id`) zeigt nur Freunde, die noch nicht dabei sind, und die freien Plätze.
- **Abgeschlossen** (`/community/challenges-done`) zeigt „Geschafft“ oder „Nicht geschafft“ und den Zeitraum.
- **Code:**
  - `services/challengeApi.js` und `challengeNormalizers.js`
  - `utils/challengeFormat.js` (Texte, Bereiche, Diagramm)
  - `hooks/useChallengeLists.js`
  - `components/challenges/*`
  - vier Screens
- **Tests:** Mobile 1226 grün (neu: Normalizer, Texte/Zahlen, Zielbereiche passend zur API, Startoptionen, Diagramm).

### Manuell testen (C2)
1. Ohne C1-Backend: Tab „Challenges“ zeigt „Challenges kommen bald“, Chats und Feed laufen normal.
2. Challenge mit einem Freund erstellen: Nach dem Erstellen öffnet sich die Challenge-Seite, der Freund sieht die Einladung oben im Tab.
3. Annehmen beim Freund: Die Karte wandert nach „Laufend“, die Rangliste zeigt beide.
4. Schritte sammeln und den Tab neu öffnen: Ring und „Heute“ steigen.
5. Verlassen: Die Challenge verschwindet aus „Laufend“. Nach dem Ende steht sie unter „Abgeschlossen“ als „Verlassen“.

## Stand C3
Siehe [c3-plan.md](./c3-plan.md).
