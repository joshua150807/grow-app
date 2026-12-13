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

## Antworten (13.12.)
1. **Mehr Tage, mehr Punkte, aber nicht frei wählbar:** fest 7 Grow Points pro Challenge-Tag (3 Tage = 21, 7 Tage = 49, 14 Tage = 98, 30 Tage = 210). Der Admin kann die Punkte weder wählen noch ändern; die API nimmt kein Punkte-Feld an.
2. **Kein Bonus** für Platz 1 bis 3.
3. **Schritte-Challenges bekommen Punkte**, mit der Regel: Wer an mehr als der Hälfte der nötigen Tage genau 50.000 Schritte hat, bekommt keine Punkte. Der Fall wird als Ablehnung `challenge_steps_capped` vermerkt.
4. **Ja:** Der Ersteller kann eine eigene Challenge absagen, solange sie nicht gestartet ist.
5. **Push** am Morgen nach dem Ende.

## Stand C4 (umgesetzt 13.12.)
- **Migration** `20261231120000_community_challenge_results.sql`, additiv:
  - An der Challenge: `cancelled_by`, `cancel_reason` (`creator`, `admin` oder `report`) und `results_at`.
  - Pro Person: `final_rank`, `completed` und `reward_points`.
  - Zielart `challenge` im Melde-System.
  - Rückbau: `rollback_community_challenge_results.sql`, läuft vor dem C3-Rückbau.
- **Ergebnis:**
  - Ab 8 Uhr am Morgen nach dem Ende verbucht der Server-Takt (alle 5 Minuten) jede Challenge genau einmal. `results_at` wird vorher beansprucht.
  - Gespeichert werden Platz, „geschafft“ und die Punkte jeder Person.
  - Danach bekommt jede Person einen Push, zum Beispiel „Du hast es geschafft! 🏆 Platz 2 von 5. +49 Grow Points“ oder „Diesmal hat es nicht ganz gereicht. Platz 4 von 5. Beim nächsten Mal!“.
  - Wer die Challenge verlassen hat, bekommt weder Ergebnis noch Punkte.
- **Grow Points:**
  - Gebucht wird über `grow_points_grant` mit dem Schlüssel `challenge:<id>:<person>`. Eine Person kann also nie doppelt Punkte bekommen.
  - Im Punkte-Verlauf heißt die Quelle „Grow-Challenges“. Private Challenges bringen keine Punkte.
  - Eine abgesagte Challenge wird nicht verbucht.
- **Chat:** „🏁 … ist vorbei“ nennt zusätzlich 🥇🥈🥉, sofern die Rangliste an ist. Bei geteilten Plätzen gibt es dieselbe Medaille.
- **Absagen:**
  - **Ersteller:** nur private Challenges und nur vor dem Start, über `POST /community/challenges/:id/cancel`. Andere bekommen 403, nach dem Start gibt es 409.
  - **Admin:** über das Dashboard oder über eine Meldung („Challenge absagen“).
  - **Hinweise:** Eingeladene und Teilnehmende bekommen einen Push „Challenge abgesagt“. Im Chat steht „Die Challenge … wurde abgesagt“.
- **Admin-Dashboard:** Neue Kachel „Grow-Challenges“ mit der Zahl der geplanten und laufenden Challenges.
  - **Liste:** zeigt Status, Punkte und Teilnehmer.
  - **Anlegen:** wie der normale Erstell-Bildschirm. Der Start ist bis zu 60 Tage im Voraus möglich, die Punkte stehen fest daneben.
  - **Bearbeiten:** Titel und Beschreibung, nur vor dem Start.
  - **Absagen:** geplant oder laufend, ohne Punkte.
  - **Routen:** `GET/POST /v1/admin/community/challenges`, `PATCH /:id` und `POST /:id/cancel`. Jeder Aufruf prüft die Rolle in `profiles.role` selbst.
- **Melden:**
  - Zielart `challenge`. Melden kann nur, wer eine private Challenge sieht und sie nicht selbst erstellt hat; Grow-Challenges stammen vom Team.
  - „Challenge absagen“ in den Admin-Meldungen sagt sie mit Grund `report` ab.
- **App:**
  - **Ergebnis-Karte** „Geschafft 🏆“ oder „Diesmal nicht“ mit Platz, Wert und Punkten. Vor der Buchung steht „kommen morgen früh“.
  - **Endstand** mit 🥇🥈🥉.
  - **Abgeschlossen-Liste** mit Platz und Punkten.
  - **Punkte sichtbar:** „🏆 49 Grow Points“ auf Grow-Challenges unter „Entdecken“ und auf der Challenge-Seite.
  - **Menü „…“:** Freunde einladen, Challenge absagen oder Challenge melden.
  - **Abgesagt:** Hinweis-Karte auf der Challenge-Seite.
  - **Pushes:** Ergebnis und Absage öffnen die Challenge.
- **Alte Apps:**
  - Neue Felder werden ignoriert. Die neuen Systemnachrichten erscheinen als „Gruppe aktualisiert“.
  - Eine abgesagte Challenge zeigen alte Apps als „läuft“. Beitreten wird trotzdem abgelehnt.
- **Tests:**
  - API-Unit: 1372 grün.
  - Integration Community/Social: 274 grün. Neu sind 5 Tests:
    - Punkte nur einmal und nur für Grow-Challenges.
    - Schritte am Deckel werden abgelehnt.
    - Plätze und Podium.
    - Absagen durch den Ersteller nur vor dem Start.
    - Admin-Routen nur für Admin/CEO, mit Start bis 60 Tage und ohne Punkte beim Absagen.
    - Melden und Absagen über die Meldung.
  - Rückbau-Test um C4 erweitert.
  - Mobile: 1231 grün.

### Ausrollen
1. Migration `20261231120000_community_challenge_results.sql` einspielen (liegt auch als `.preview/grow-migration-c4.sql` bei).
2. Backend deployen.
3. OTA-Update.

### Manuell testen (C4)
1. Als Admin im CEO Dashboard auf „Grow-Challenges“ tippen und eine Challenge mit Start „Heute“ und 3 Tagen anlegen. Erwartet: 21 Grow Points stehen fest, die Challenge erscheint unter „Entdecken“ mit „🏆 21 Grow Points“.
2. Eine geplante Grow-Challenge bearbeiten, also Titel ändern, und speichern. Bei einer laufenden gibt es kein „Bearbeiten“.
3. Als normale Person `GET /v1/admin/community/challenges` aufrufen. Erwartet: 403.
4. Eigene private Challenge mit Start morgen anlegen und Freunde einladen. Danach „…“ → „Challenge absagen“. Erwartet: Die Eingeladenen bekommen einen Push, die Challenge zeigt „Abgesagt“.
5. Bei einer laufenden eigenen Challenge fehlt „Challenge absagen“ im Menü.
6. Als eingeladene Person „…“ → „Challenge melden“. Als Admin in den Meldungen „Challenge absagen“. Erwartet: Die Challenge ist für alle abgesagt.
7. In der Datenbank eine Grow-Challenge auf „gestern beendet“ setzen (`starts_on` und `ends_on` zurück) und nach 8 Uhr den nächsten Takt abwarten. Erwartet:
   - Ergebnis-Push.
   - Ergebnis-Karte mit Platz und Punkten.
   - Eintrag „Grow-Challenges“ im Punkte-Verlauf.
   - Ein zweiter Takt bucht nichts doppelt (`grow_points_log`, Schlüssel `challenge:<id>:<person>`).
8. Dieselbe Prüfung mit 50.000 Schritten an mehr als der Hälfte der Tage. Erwartet: keine Punkte, eine Ablehnung `challenge_steps_capped`.
