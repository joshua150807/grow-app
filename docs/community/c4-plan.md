# C4 – Abschluss, Grow Points, Grow-Challenges im Admin-Dashboard, Melden (Plan)

Stand: 13.12.2026 · Grundlage: [c-plan.md](./c-plan.md) (Antwort 4: Grow Points nur für abgeschlossene Grow-Challenges), [c3-plan.md](./c3-plan.md)

## Ziel
Eine Challenge hat ein sichtbares Ende mit Ergebnis. Grow-Challenges bringen Grow Points. Admin/CEO legen Grow-Challenges in der App an und können sie beenden. Eigene Challenges lassen sich melden.

## Vorschlag

### 1. Abschluss und Ergebnis
- **Ergebnis-Karte** oben auf der Challenge-Seite, sobald sie vorbei ist:
  - „Geschafft 🏆“ oder „Diesmal nicht“.
  - Dein Platz, sofern die Rangliste an ist.
  - Erreichte Tage oder Summe.
  - Bei Grow-Challenges die gutgeschriebenen Punkte.
- **Endstand:** Die Rangliste bleibt als Endstand stehen, die Plätze 1 bis 3 mit Medaillen 🥇🥈🥉.
- **Abgeschlossen-Liste** (C2) zeigt zusätzlich Platz und Punkte.
- **Chat:** „🏁 … ist vorbei“ (C3) nennt zusätzlich die Plätze 1 bis 3, wenn die Rangliste an ist.
- **Push** am Morgen nach dem Ende an alle Teilnehmer:
  - „🏁 10k Woche ist vorbei – du hast es geschafft!“
  - Bei Grow-Challenges: „+50 Grow Points“.

### 2. Grow Points (nur Grow-Challenges)
- **Buchung:**
  - Gebucht wird am Tag nach dem Ende vom Server-Takt aus C3, über die vorhandene Punkte-Buchung `grow_points_grant`.
  - Jede Buchung hat einen festen Schlüssel aus Challenge und Person, kann also nie doppelt gebucht werden.
  - Sie zählt im Punkte-Verlauf als „Grow-Challenge geschafft“.
- **Bedingung:** Ziel erreicht. Wer die Challenge verlassen hat, bekommt nichts.
- **Höhe:** legt der Admin pro Challenge fest, mit Obergrenze (siehe Frage 1). Die Punkte stehen sichtbar auf der Challenge-Karte („🏆 50 Grow Points“).
- **Schutz:**
  - Schritte schreibt das Handy selbst, deshalb sind sie leichter zu fälschen. Sie werden schon jetzt bei 50.000 pro Tag gedeckelt.
  - Zusätzlich gilt: Wer an mehr als der Hälfte der Tage genau 50.000 hat, bekommt keine Punkte. Der Fall wird in den vorhandenen Punkte-Ablehnungen vermerkt, damit der Admin es sieht.
- **Admin-Korrektur:** Punkte lassen sich über das vorhandene `grow_points_revoke` zurücknehmen; keine neue Oberfläche dafür.

### 3. Grow-Challenges im Admin-Dashboard
- **Liste:** Neuer Eintrag „Grow-Challenges“ im Admin-Dashboard (nur Admin/CEO) mit laufenden, geplanten und beendeten Challenges und Teilnehmerzahl.
- **Anlegen:**
  - Titel, Beschreibung, Art, Ziel und Dauer wie beim normalen Erstellen.
  - Zusätzlich: Start bis zu 60 Tage im Voraus, Grow Points (0 bis Obergrenze), Rangliste an oder aus.
- **Bearbeiten und Beenden:**
  - Vor dem Start lassen sich Titel, Beschreibung und Punkte noch ändern.
  - „Abbrechen“ beendet eine Challenge ohne Punkte. Teilnehmer bekommen einen Hinweis.
- **Backend:** neue Routen unter `/v1/admin/community/challenges`. Die Rolle prüft das Backend selbst, wie bei der Social-Moderation.

### 4. Melden
- **Was:** Eigene Challenges lassen sich melden, etwa wegen eines beleidigenden Titels oder einer Beschreibung.
- **Wie:** Über das vorhandene Melde-System mit neuer Zielart `challenge`. Die Meldung landet in den bestehenden Admin-Meldungen.
- **Admin-Aktion:** Der Admin kann die Challenge abbrechen („remove_content“).
- **In der App:** Menü „…“ oben rechts auf der Challenge-Seite mit „Melden“. Für den Ersteller steht dort stattdessen „Challenge abbrechen“.

### 5. Migration und Tests
- **Migration (additiv, mit Rückbau-Skript):**
  - Spalten `reward_points`, `results_at` und `cancel_reason` an der Challenge.
  - Pro Person Spalten für Platz, Ergebnis und gebuchte Punkte.
  - Zielart `challenge` im Melde-System.
- **Integrationstests:**
  - Punkte nur bei Grow-Challenges und nur einmal.
  - Verdächtige Schritte werden abgelehnt.
  - Admin-Routen sind nur für Admin/CEO.
  - Abbrechen stoppt Punkte und Nachrichten.
  - Melden funktioniert.
- **App-Tests** für Ergebnis-Texte und Medaillen.

## Fragen
1. **Wie viele Grow Points?** Zum Vergleich: ein Training bringt 20 Punkte, höchstens 40 am Tag. Vorschlag: Der Admin wählt pro Challenge, höchstens 200. Als Vorgabe 7 Tage = 50, 14 Tage = 100, 30 Tage = 200. Passt das, oder lieber feste Werte?
2. **Extra für Platz 1 bis 3?** Vorschlag: nein, nur fürs Schaffen. Bei Schritten lädt ein Bonus zum Fälschen ein. Oder doch einen kleinen Bonus?
3. **Schritte-Challenges mit Punkten:** Mit der Regel „mehr als die Hälfte der Tage genau 50.000 → keine Punkte“ zulassen? Oder Grow-Challenges mit Punkten nur für Deep Work und Training?
4. **Abbrechen eigener Challenges:** Soll der Ersteller seine eigene Challenge abbrechen können (zum Beispiel bei einem Tippfehler im Titel)? Vorschlag: ja, solange sie noch nicht gestartet ist. Danach nur noch über Melden oder den Admin.
5. **Ergebnis-Push am Morgen nach dem Ende:** ja, wie vorgeschlagen, oder reicht die Nachricht im Chat?
