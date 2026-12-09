# Testblock-Checkliste – Bugfixes Dezember 2026

Branch: `claude/wizardly-clarke-fzlnpq` · Nichts davon wurde auf einem echten Gerät getestet.

## Vor dem Test: Reihenfolge beim Ausrollen

1. Migrationen ausführen: Plan-Kategorien, `community_scheduled_messages`, `community_group_profiles`.
2. Backend deployen (enthält auch die neuen Zeitlimits für Datenbank und R2).
3. Danach das EAS-Update veröffentlichen. Ein neuer Build ist nicht nötig.

## Block A – erste Runde

| Nr. | Was prüfen | Erwartet |
|---|---|---|
| A1 | Einstellungen, Feedback, Empfehlungen, Admin: lange Seite runterscrollen | Zurück-Knopf bleibt oben stehen |
| A2 | Training V2 (Plan, Editor, Einheit): scrollen | Zurück bleibt oben stehen |
| A3 | Profilbild antippen | Vollbild, mit zwei Fingern zoombar |
| A4 | Beitrag/Story mit Hoch- und Querformatbild ansehen | Ganzes Bild sichtbar, schwarze Ränder statt Abschneiden |
| A5 | Im Chat lange auf Senden drücken → Zeit wählen | Nachricht wird zur geplanten Zeit gesendet |
| A6 | Trainingseditor: Übung per Pfeil hoch/runter | Klappt beim ersten Tippen |
| A7 | Trainingseditor: Übung eintippen | Vorschläge erscheinen beim ersten Tippen |
| A8 | Pläne mit Kategorie Gym / Laufen / Regeneration anlegen | Je Kategorie ein aktiver Plan, mehrere Kategorien gleichzeitig möglich |
| A9 | Gruppe verlassen | Kein Fehlerbildschirm, zurück zur Liste |
| A10 | Als Gruppen-Admin Gruppenbild setzen | Bild erscheint für alle Mitglieder |
| A11 | Als Gruppen-Admin Beschreibung setzen | Beschreibung sichtbar, Nicht-Admins können sie nicht ändern |

## Block B – zweite Runde

| Nr. | Was prüfen | Erwartet |
|---|---|---|
| B1 | Aufgabe erledigen, die Grow-Punkte gibt (Training, Feedback …) | Punktestand aktualisiert sich nach wenigen Sekunden, ohne App-Neustart; kein Dauerladen |
| B2 | Feedback schreiben | Tastatur hat „Fertig“ unten rechts; Tippen außerhalb des Feldes schließt sie |
| B3 | Empfehlung öffnen → Grow Score antippen | Kleines „i“, Erklärung „Warum X/10?“ klappt auf |
| B4 | Beitrag/Story: Person markieren, 2–3 Buchstaben tippen | Vorschläge erscheinen; Markierung im Bild verschiebbar; Antippen entfernt sie |
| B5 | Beim Markieren tippen | Suchfeld steht oben, Text komplett sichtbar |
| B6 | Story: Leute markieren → „Fertig“ | Knopf liegt unter der Statusleiste und ist tippbar; Story lässt sich posten |
| B7 | Mehrere Stories posten: Foto, Video, mit Stickern/Text/Markierung | Kein Absturz; Upload läuft jetzt nativ aus der Datei |
| B8 | Statistik → Gewohnheiten wechseln, auch während man eine Gewohnheit hält | Seite scrollt immer |
| B9 | Gewohnheit: Mülleimer rechts neben dem Stift antippen | Abfrage „Willst du … wirklich löschen?“; Abbrechen löscht nichts |
| B10 | Training abschließen, direkt danach Handy sperren, nach 1 Min. entsperren | Spätestens nach ca. 20–45 s fertig oder „wird später hochgeladen“; nie Endlos-Laden |
| B11 | Feedback öffnen → Tab „Tools“ → zurück zu Profil | Profilmenü statt Feedback |
| B12 | Training: Satz mit leeren Feldern abhaken (grau stehen die Werte vom letzten Mal) | Die grauen Werte werden übernommen; beim nächsten Training stehen alle Werte da |
| B13 (dein Punkt 23) | Beitrag mit 1–3 Bildern bzw. einem Video posten, auch mal kurz die App wechseln | Upload in Sekunden statt Minuten; hängt nichts mehr endlos (spätestens nach 90 s Fehlermeldung mit „erneut versuchen“) |

## Wenn etwas abstürzt

iPhone: Einstellungen → Datenschutz & Sicherheit → Analyse & Verbesserungen → Analysedaten →
Eintrag `Grow-<Datum>…ips` öffnen → Teilen → an das Entwicklerteam schicken.
