# Phase C – Challenges

Stand: 13.12.2026 (Plan, Fragen offen) · Branch: `claude/peaceful-ritchie-yfm0zc`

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
