# Abnahme Community-Redesign (R4, B1–B10, C1–C4)

Test-Build `community-testflight` (iOS). Stand 13.12.2026, nach dem Merge von [#53](https://github.com/joshua150807/grow-app/pull/53).

Abgehakt wird pro Punkt. Was nicht klappt, bitte mit Nummer melden (z. B. „B5.3 geht nicht“), am besten mit Screenshot.

## Vorbereitung
- [ ] **Konten:**
  - **A** und **B** sind befreundet.
  - **C** ist mit niemandem befreundet.
  - **A** ist Admin/CEO.
  - Für Gruppen und Challenges ist ein Konto **D** hilfreich, das mit A befreundet ist.
  - Mit zwei Handys geht es am einfachsten. Sonst ein Gerät mit Ab- und Anmelden, aber Pushes und „tippt …“ brauchen zwei Geräte.
- [ ] Der Build ist aus TestFlight installiert, und die App wurde einmal ganz geschlossen und neu geöffnet.
- [ ] Pushes sind erlaubt.
- [ ] `GIPHY_API_KEY` ist bei Railway `community-test` eingetragen, und das letzte Deploy ist grün.

## R4 – Gruppen und Anfragen im neuen Look
1. [ ] **Neue Gruppe:** A erstellt mit B und D eine Gruppe mit Namen. Die Freundesauswahl und die neue Gruppe sehen im neuen Look aus.
2. [ ] **Gruppeninfo:** Sie zeigt Kopfkarte, Mitglieder und Benachrichtigungen. Als Admin kann A Namen und Bild bearbeiten.
3. [ ] **Verlassen und Melden** sind in der Gruppeninfo erreichbar.
4. [ ] **Nachrichtenanfragen:** Die Liste und die Anfrage-Leiste im Chat sind im neuen Look (siehe B8).

## B1 – Gelesen, „tippt …“, Online
1. [ ] A schreibt B. A sieht ✓, und sobald B den Chat öffnet, ✓✓ in Gold und „Gelesen“, ohne neu zu laden.
2. [ ] B tippt. Bei A steht im Chat-Kopf „schreibt …“, das nach ein paar Sekunden ohne Tippen verschwindet.
3. [ ] B hat die App offen. Bei A erscheinen ein grüner Punkt am Avatar und „Gerade aktiv“. B schließt die App, nach ein paar Minuten steht „Vor X Min. aktiv“.
4. [ ] B schaltet in den Einstellungen die Lesebestätigungen aus. Dann sehen weder A noch B ✓✓ im gemeinsamen Chat.
5. [ ] B schaltet den Online-Status aus. Dann sehen beide keinen Status voneinander.
6. [ ] **Gruppe:** ✓✓ erscheint erst, wenn alle gelesen haben.

## B2 – Nachrichten-Aktionen
1. [ ] **Antworten:** Nach links wischen oder halten und „Antworten“ zeigt das Zitat. Ein Tipp aufs Zitat springt zur Nachricht.
2. [ ] **Reaktion:** Halten und ein Emoji wählen. Die Reaktion erscheint unter der Blase, und B bekommt einen Push.
3. [ ] **Bearbeiten:** Eine eigene Nachricht innerhalb von 15 Minuten ändern. Sie zeigt „Bearbeitet“; nach 15 Minuten fehlt die Option.
4. [ ] **Weiterleiten:** An bis zu 5 Chats; die Nachricht zeigt dort „Weitergeleitet“.
5. [ ] **Anpinnen:** Bis zu 3 Nachrichten. Die Leiste unter dem Kopf springt hin, und ✕ löst den Pin.
6. [ ] **Für mich löschen:** Die Nachricht ist nur bei mir weg.
7. [ ] **Zurückrufen:** Die Nachricht ist bei allen „gelöscht“.
8. [ ] **Kopieren:** Der Text landet in der Zwischenablage. Das geht nur im neuen Build.
9. [ ] **Admins:** A macht in der Gruppeninfo B zum Admin. Im Chat erscheint ein Systemhinweis.
10. [ ] **Erwähnungen:** In der Gruppe `@` tippen zeigt Vorschläge, und die Erwähnung ist gold.
11. [ ] **Stufe „Erwähnungen“:** D stellt sie ein. D bekommt nur Pushes bei `@D` oder Antworten auf eigene Nachrichten.
12. [ ] **Nachfolge:** A (Ersteller) verlässt die Gruppe, dann wird der Admin B Ersteller.

## B3 – Chats halten
1. [ ] **Wischen:** Einen Chat nach links wischen und „Anpinnen“. Er steht oben mit Pin. Mehr als 3 gehen nicht, es kommt ein Hinweis.
2. [ ] **Stummschalten:** Chat halten, „Stummschalten 8 Stunden“. Die Zahl ist grau, und es kommt kein Push.
3. [ ] **Archivieren:** Der Chat landet unter „Archivierte Chats“. Er bekommt keine Pushes, und die Badge zählt ihn nicht mit.
4. [ ] **Menü im Chat:** ⋮ im Chat öffnet das Blatt mit Info, Anpinnen, Stummschalten, Archivieren und Melden.

## B4 – Fotos im Chat
1. [ ] **Fotos:** „+“, dann „Fotos“, 3 Fotos mit Bildunterschrift senden. Bei B erscheinen ein Album und ein Push „📷 …“.
2. [ ] **Kamera:** „+“, dann „Kamera“, ein Foto aufnehmen und senden. Beim ersten Mal erscheint der neue Kamera-Text mit „Chats“.
3. [ ] **Vollbild:** Ein Tipp aufs Album öffnet das Vollbild, Wischen blättert.
4. [ ] **Halten:** Weiterleiten, Bildunterschrift bearbeiten, Zurückrufen und Melden gehen.
5. [ ] **Anfrage:** Bei einer offenen Nachrichtenanfrage (C an A) gibt es kein „+“.

## B5 – Sprachnachrichten
1. [ ] **Kurz antippen:** Das Mikrofon kurz antippen zeigt „Zum Aufnehmen gedrückt halten“; nichts wird gesendet.
2. [ ] **Erstes Halten:** iOS fragt nach dem Mikrofon, mit dem neuen Text mit „Sprachnachrichten“.
3. [ ] **Aufnehmen und senden:** Halten zeigt die rote Anzeige und die Zeit. Loslassen sendet.
4. [ ] **Verwerfen und Einrasten:** Nach links wischen verwirft. Nach oben wischen rastet ein; danach sendet Senden, und der Papierkorb verwirft.
5. [ ] **Abspielen:** Die Nachricht spielt auch mit Stumm-Schalter. Das Tempo lässt sich auf 1×, 1,5× und 2× stellen, ein Tipp in die Wellenform springt.
6. [ ] **Angehört:** B hört ab, dann wird das Mikrofon bei A gold (nur im Direktchat).
7. [ ] **Anfrage:** Bei einer offenen Nachrichtenanfrage gibt es keinen Mikrofon-Knopf.

## B6 – GIFs
1. [ ] **Öffnen:** „+“, dann „GIF“, zeigt Trends und „Powered by GIPHY“.
2. [ ] **Suchen:** „jubel“ liefert Ergebnisse, und der Reiter „Sticker“ zeigt Sticker.
3. [ ] **Senden:** Ein GIF antippen erscheint sofort im Chat. B bekommt einen Push „hat ein GIF gesendet“.
4. [ ] **Halten:** Antworten, Reagieren, Weiterleiten, Zurückrufen und Melden gehen; Bearbeiten und Kopieren fehlen.
5. [ ] **Jugendschutz:** Ein gesperrter Begriff (z. B. „porn“) liefert keine Ergebnisse.

## B7 – Notizen
1. [ ] **Teilen:** „Notiz +“, dann „Abendrunde?“ teilen. Die Blase steht über dem eigenen Avatar.
2. [ ] **Sichtbarkeit:** B sieht die Notiz, C nicht.
3. [ ] **Herz:** B gibt ein Herz, und A bekommt einen Push „@B gefällt deine Notiz“.
4. [ ] **Antworten:** B antwortet. Die Antwort steht im Direktchat mit Zitat.
5. [ ] **Links:** Ein Link oder ein gesperrtes Wort in der Notiz wird abgelehnt.

## B8 – Nachrichtenanfragen
1. [ ] **Anfrage:** C schreibt A. A bekommt einen Push „Neue Nachrichtenanfrage“, und der Chat steht nur unter „Nachrichtenanfragen“.
2. [ ] **Weitere Nachrichten:** C schreibt noch zweimal, ohne weiteren Push. Danach ist das Eingabefeld bei C gesperrt.
3. [ ] **Annehmen:** A nimmt an, danach chatten beide normal.
4. [ ] **„Nur Freunde“:** A stellt unter „Wer darf mir schreiben“ „Nur Freunde“ ein. C sieht bei A keinen Knopf „Nachricht“.

## B9 – Menschen entdecken
1. [ ] **Vorschläge:** C und B werden befreundet. Bei A erscheint C unter „Vorschläge für dich“ mit „1 gemeinsamer Freund“.
2. [ ] **Ausblenden:** ✕ bei C, dann bleibt C weg, auch nach dem Neuladen.
3. [ ] **Gemeinsame Freunde:** Auf dem Profil von C steht die Zeile, und ein Tipp öffnet die Liste.
4. [ ] **Nicht vorschlagen:** C schaltet „Mich anderen vorschlagen“ aus. C taucht nicht mehr auf, ist aber über die Suche zu finden.

## B10 – Feed
1. [ ] **Entdecken:** „Entdecken“ zeigt öffentliche Beiträge; Gefolgte und Blockierte tauchen dort nicht auf.
2. [ ] **Speichern:** Das Lesezeichen wird gold. Der Beitrag steht im eigenen Profil unter „Gespeichert“, ein zweiter Tipp entfernt ihn.
3. [ ] **Kommentar-Vorschau:** Unter einem Beitrag mit Kommentaren stehen bis zu 2.

## C – Challenges (A, B, D)
1. [ ] **Tab:** „Challenges“ zeigt Laufend, Einladungen, Entdecken und Abgeschlossen.
2. [ ] **Erstellen:** A erstellt eine Challenge mit „8.000 Schritte pro Tag, 7 Tage, Start heute“ und lädt B und D ein. Danach öffnet sich die Challenge-Seite.
3. [ ] **Einladung:** B und D bekommen einen Einladungs-Push, ein Tipp öffnet die Challenge.
4. [ ] **Annehmen:** B nimmt an. Es entsteht die Gruppe „🏆 Titel“ mit A und B, darin „Chat zur Challenge …“ und „@B macht mit“. D nimmt an und wird hinzugefügt.
5. [ ] **Chat-Leiste:** Im Gruppenchat steht unter dem Kopf die Challenge-Leiste mit Ring. Ein Tipp öffnet die Challenge.
6. [ ] **Fortschritt:** Schritte sammeln und den Tab neu öffnen. Ring und „Heute“ steigen, die Rangliste stimmt.
7. [ ] **Ziel erreicht:** Spätestens 5 Minuten nach dem Erreichen steht „🎉 … hat das Ziel erreicht!“ im Chat, und die anderen bekommen einen Push.
8. [ ] **Abends:** Um 19 Uhr kommt bei offenem Tagesziel eine Erinnerung als Push, um 21 Uhr „📊 Tagesstand“ im Chat. Beides einmal pro Tag.
9. [ ] **Verlassen:** D verlässt die Challenge und bleibt im Chat.
10. [ ] **Absagen:** A erstellt eine Challenge mit Start morgen. „…“ zeigt „Challenge absagen“; danach bekommen die Eingeladenen einen Push, und die Challenge zeigt „Abgesagt“.
11. [ ] **Kein Absagen nach dem Start:** Bei der laufenden Challenge aus Punkt 2 fehlt im Menü „Challenge absagen“.
12. [ ] **Melden:** B öffnet „…“, dann „Challenge melden“. Die Meldung erscheint bei A im Admin-Dashboard unter „Meldungen“ und zeigt den Titel. „Challenge absagen“ sagt sie für alle ab.
13. [ ] **Admin-Kachel:** A öffnet im CEO Dashboard „Grow-Challenges“ und legt eine Challenge an: „Heute, 3 Tage“. Daneben stehen fest 21 Grow Points, die sich nicht ändern lassen.
14. [ ] **Entdecken:** Die Grow-Challenge steht bei B unter „Entdecken“ mit „🏆 21 Grow Points“. B macht mit.
15. [ ] **Bearbeiten:** Eine geplante Grow-Challenge, etwa „Start in 1 Woche“, lässt sich im Admin bearbeiten (Titel). Bei der laufenden gibt es nur „Absagen“.
16. [ ] **Ergebnis:** Kommt am Morgen nach dem Ende der Challenge aus Punkt 13, also in 4 Tagen ab 8 Uhr.
    - Push mit Ergebnis.
    - Ergebnis-Karte „Geschafft 🏆“ mit Platz und Punkten.
    - Medaillen in der Rangliste.
    - „Grow-Challenges“ im Punkte-Verlauf.
    - Im Chat einer privaten Challenge: „ist vorbei“ mit 🥇🥈🥉.
17. [ ] **Ohne Admin-Rolle:** B sieht im Profil keinen Zugang zum Admin-Dashboard.

## Allgemein
- [ ] Alle Bildschirme haben keine abgeschnittenen Texte und nichts unter der Tab-Leiste.
- [ ] Bei Flugmodus erscheinen Fehlerhinweise statt leerer Seiten, und nach dem Einschalten lädt alles wieder.
- [ ] Ein Push-Tipp öffnet jeweils die passende Stelle: Chat, Notiz, Challenge oder Anfrage.

## Ergebnis
Was hakt, mit Nummer melden. Ich behebe es auf `claude/peaceful-ritchie-yfm0zc`. Kleine Korrekturen kommen per OTA:

```bash
npm run update:community -- "Community Fixes"
```

Ein neuer Build ist nur nötig, wenn sich etwas Natives ändert.
