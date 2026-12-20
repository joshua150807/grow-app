# Social-Profil – Gesamtcheck vor dem Merge (Stand 07.12.2026)

Ein Durchgang für alles auf `claude/social-profile-dev`: S1–S16, S17a/b/d/e, S18a/b, S19, S20.
Noch **nicht** enthalten: S17c Musik (wartet auf Lizenz), S21 Teilen (nicht gebaut).

**Accounts:** A (öffentlich), B (mit A befreundet, folgt A), C (nicht befreundet, folgt A), D (fremd, folgt niemandem), Admin/CEO.
**Geräte:** möglichst ein iPhone und ein Android-Handy (Android 13 oder neuer, wenn möglich zusätzlich ein älteres).
Abhaken: `[ ]` → `[x]`. Fehler direkt darunter notieren (Gerät, Account, was passiert ist).

---

## 0. Vorbereitung

- [ ] **Migrationen:** Diese Abfrage im Supabase SQL Editor ausführen. Jede Spalte muss `true` liefern:
  ```sql
  select
    to_regclass('public.follows') is not null                     as s1_follows,
    to_regclass('public.social_media_uploads') is not null        as s2_uploads,
    to_regclass('public.posts') is not null                       as s5_posts,
    exists (select 1 from information_schema.columns where table_name = 'messages' and column_name = 'post_id')  as s7_shares,
    to_regclass('public.stories') is not null and to_regclass('public.highlights') is not null              as s9_s13_stories,
    to_regclass('public.story_likes') is not null                 as s18a_likes,
    exists (select 1 from information_schema.columns where table_name = 'conversations' and column_name = 'request_status') as s18b_requests,
    to_regclass('public.post_tags') is not null                   as s20_tags,
    to_regclass('public.close_friends') is not null               as s17d_close_friends,
    to_regclass('public.story_poll_votes') is not null            as s17b_stickers;
  ```
- [ ] **Railway `community-test`:** Deploy-Branch `claude/social-profile-dev`, letzter Deploy grün. Gesetzt: `SOCIAL_ENABLED=true` und die R2- und OpenAI-Variablen. Die Werte nur in Railway ansehen, nie kopieren.
- [ ] **Railway `grow-api` (Prod):** `SOCIAL_ENABLED` fehlt oder ist aus. Am Prod-Deploy ist nichts verändert.
- [ ] **App-Version bleibt `1.0.11`** (Entscheidung 09.12.2026). Folge: Alte 1.0.11-Builds bekommen das OTA ebenfalls. Kamera, Zeichnen und Speichern sind dort ausgeblendet, siehe Abschnitt 12. Vorher prüfen: 1.0.11 darf noch nicht im App Store veröffentlicht sein, sonst lehnt Apple den Upload mit derselben Version ab.
- [ ] **Nativer Build** für `community-testflight` (iOS, und Android, falls ihr Android testet). Den Build installieren.
- [ ] **OTA** aus `apps/mobile` auf dem Branch:
  ```bash
  npm run update:community -- "Social-Profil komplett: S1-S20, Kamera, Editor, Stories"
  ```
- [ ] Die App einmal komplett schließen und neu öffnen, damit das OTA geladen ist.

---

## 1. Profil, Folgen, Privatsphäre (S1–S4, S19)

- [ ] Profil-Tab im neuen Aufbau: Profilbild, Zähler, Name, Bio, „Profil bearbeiten“, Statistik-Button, Highlights, Raster. Statistiken, Feedback und Einstellungen sind erreichbar.
- [ ] Profilbild ändern und Profil bearbeiten funktionieren.
- [ ] D öffnet ein privates Profil: Aus „Folgen“ wird „Angefragt“. Angezeigt wird „Dieses Profil ist privat“, ohne Beiträge, Stories, Highlights oder Listen.
- [ ] Die Person mit dem privaten Profil bestätigt die Anfrage. D sieht „Gefolgt“, die Zähler stimmen.
- [ ] Anfrage ablehnen und Anfrage zurückziehen funktionieren.
- [ ] Wechsel von privat auf öffentlich: Es kommt ein Hinweis, offene Anfragen werden automatisch bestätigt.
- [ ] Follower- und Gefolgt-Listen: Folgen direkt aus der Liste, einen eigenen Follower entfernen.
- [ ] Blockieren entfernt Follows in beide Richtungen. Profil, Beiträge, Stories und Kommentare sind gegenseitig unsichtbar.
- [ ] S19: Langes Drücken auf ein Profilbild öffnet es groß, Loslassen schließt es. Prüfen in Profil, Story-Leiste, Feed, Kommentaren, Aktivität und Listen. Ohne Profilbild passiert nichts.

## 2. Beiträge, Likes, Kommentare, Markieren (S5–S7, S20)

- [ ] Beitrag mit mehreren Fotos (bis 10): Seitenverhältnis wählen, Reihenfolge ändern, Bildunterschrift schreiben.
- [ ] Bildunterschrift nachträglich bearbeiten, Beitrag löschen.
- [ ] Video-Beitrag (≤ 60 s): Bei A steht „wird geprüft“. Der Admin spielt das Video im Dashboard ab und gibt es frei, danach ist es sichtbar.
- [ ] Like per Herz und per Doppeltipp. A sieht die Liste der Likes für eigene Beiträge.
- [ ] Kommentar schreiben und löschen (als Verfasser des Kommentars und als Verfasser des Beitrags). Kommentare für einen Beitrag abschalten.
- [ ] Kommentar mit Schimpfwort: wird blockiert oder landet in der Admin-Prüfung.
- [ ] Beitrag in einen Chat senden. Der Empfänger öffnet ihn, tippt weiter und landet auf dem Profil.
- [ ] Beitrag und Kommentar melden. Der Admin entfernt den Inhalt aus der Meldung.
- [ ] S20: Beim Erstellen B auf dem Foto markieren und „mit @B“ schreiben. B bekommt genau eine Push „Neue Markierung“, die auch in der Aktivität steht.
- [ ] S20: Ein Tipp aufs Foto zeigt die Namen, ein Tipp auf den Namen öffnet das Profil. Bei B steht der Beitrag im Reiter „Markiert“.
- [ ] S20: B wählt „…“ → „Markierung entfernen“. Die Markierung ist weg, auch im Reiter „Markiert“.
- [ ] S20: B stellt „Wer darf mich markieren: Niemand“ ein. Danach ist B in der Suche ausgegraut.
- [ ] S20: Ein Kommentar mit @B löst die Push „Neue Erwähnung“ aus, ein Tipp auf @B öffnet das Profil.

## 3. Feed im Community-Tab (S8)

- [ ] Oben die Story-Leiste: eigene Story zuerst, dann ungesehene, dann gesehene.
- [ ] Darunter die Beiträge der Leute, denen man folgt, neueste zuerst. Beim Scrollen wird nachgeladen.
- [ ] Ein Video spielt nur im sichtbaren Beitrag und stoppt beim Weiterscrollen.

## 4. Story-Kamera (S17a, nur im neuen nativen Build)

- [ ] „Neue Story“ öffnet die Vollbild-Kamera. Beim ersten Mal fragt die App nach Kamera und Mikrofon.
- [ ] Tippen macht ein Foto, mit Rück- und mit Frontkamera. Danach öffnet sich der Editor.
- [ ] Blitz aus/auto/an mit der Rückkamera. Bei „an“ leuchtet das Licht während eines Videos.
- [ ] Halten nimmt ein Video auf: goldener Ring und Zeit oben. Loslassen nach etwa 5 s öffnet den Editor mit dem Video.
- [ ] Halten bis 30 s: Die Aufnahme stoppt von selbst, das Video ist da.
- [ ] Ganz kurz halten (unter einer halben Sekunde): kein Fehler, kein kaputtes Video.
- [ ] Beim Halten nach oben schieben zoomt. Ohne Aufnahme zoomen zwei Finger.
- [ ] Doppeltipp auf die Vorschau wechselt die Kamera, ebenso der Wechsel-Knopf.
- [ ] Der Galerie-Knopf öffnet die System-Auswahl. Ein ausgewähltes Foto oder Video öffnet den Editor.
- [ ] Unten „BEITRAG“ wechselt in den Beitrags-Flow.
- [ ] X im Editor führt zurück zur Kamera. Gibt es schon Ebenen, kommt vorher eine Rückfrage.
- [ ] Kamera-Erlaubnis abgelehnt: Ein Hinweis erscheint. „Einstellungen öffnen“ und „Aus der Galerie wählen“ funktionieren.
- [ ] Mikrofon abgelehnt: Videos werden ohne Ton aufgenommen und hochgeladen.
- [ ] **Android:** Halten startet die Aufnahme zuverlässig. Eine kurze Verzögerung ist normal, weil die Kamera in den Video-Modus umschaltet.

## 5. Story-Editor (S12, S17b-1, S17b-2)

- [ ] Text: Schrift, Farbe (12), Hintergrund und Ausrichtung links/mitte/rechts. Verschieben, Pinch-Skalieren, Drehen, auf den Papierkorb ziehen.
- [ ] Sticker-Fach: Uhrzeit (Antippen wechselt den Stil), Emojis.
- [ ] @Erwähnung: B suchen und als Sticker setzen. Wer Erwähnungen nicht erlaubt, ist ausgegraut.
- [ ] Umfrage mit 2–5 Antworten anlegen. Später antippen, um sie zu bearbeiten.
- [ ] Frage-Sticker anlegen und bearbeiten.
- [ ] **Zeichnen** (nur neuer Build): Stift, Marker und Neon, 3 Stärken, Farben, Rückgängig, Alles löschen, Fertig. Text bleibt über der Zeichnung.
- [ ] **Speichern** im Editor (nur neuer Build): Ein Foto landet mit allen Ebenen in den Fotos. Ein Video landet ohne Ebenen in den Fotos.
- [ ] Speichern unter Android 13+: keine Abfrage. Unter iOS: nur die Abfrage „Fotos hinzufügen“. Erlaubnis abgelehnt: Hinweis.
- [ ] Teilen mit „Deine Story“ und mit „Enge Freunde“.
- [ ] Ein Story-Video (≤ 30 s) geht zur Admin-Freigabe und läuft ab der Freigabe 24 h.

## 6. Story ansehen und interagieren (S9, S17b-1, S17e, S18a/b)

- [ ] Bei B ist der Ring gold und nach dem Ansehen grau. Tippen geht vor und zurück, Halten pausiert, Wischen nach unten schließt.
- [ ] S17e: Aus der Leiste geöffnet wischt man nach links zur nächsten Person und nach rechts zur vorigen. Nach der letzten Story einer Person geht es automatisch weiter, nach der letzten Person schließt der Viewer.
- [ ] Ebenen sehen bei B genauso aus wie im Editor (auch bei anderem Bildschirmformat), Zeichnungen eingeschlossen.
- [ ] A sieht „Gesehen von …“ und die Zuschauer-Liste.
- [ ] S18a: B tippt aufs Herz. A sieht „1 Like“ und das Herz bei B, die Aktivität zeigt „gefällt deine Story.“
- [ ] S18a: B reagiert mit 🔥. A bekommt eine Push und sieht im Chat die Story-Vorschau mit großem 🔥.
- [ ] S18a: B schreibt eine Antwort. Der Chat zeigt Vorschau und Text, ein Tipp auf die Vorschau öffnet die Story.
- [ ] Story löschen: Im Chat steht danach „Story nicht mehr verfügbar“.
- [ ] S18b: C (nicht befreundet) antwortet. A bekommt eine Push „Neue Nachrichtenanfrage“ und sieht „Nachrichtenanfragen 1“. In der Chat-Liste erscheint die Anfrage nicht.
- [ ] S18b: C kann nicht frei schreiben. A nimmt an, danach können beide schreiben. Ablehnen und Löschen: Eine neue Antwort erzeugt eine neue Anfrage.
- [ ] S18b: „Story-Antworten von: Niemand“ blendet das Antwortfeld aus. „Denen ich folge“ zeigt es nur, wenn A der Person folgt.
- [ ] S17b @: B bekommt eine Push „Neue Erwähnung“, darf die Story öffnen (auch wenn A privat ist) und kommt per Tipp auf den Sticker zum Profil.
- [ ] S17b Umfrage: B stimmt ab und sieht nur „Abgestimmt ✓“. A sieht Prozente am Sticker und den Tab „Umfrage“ (wer was gewählt hat).
- [ ] S17b Frage: B antwortet, A bekommt eine Push und sieht den Tab „Antworten“. Eine Antwort lässt sich löschen.
- [ ] S17b Frage: Eine Antwort mit Schimpfwort landet in der Admin-Moderation. A sieht sie erst nach der Freigabe.
- [ ] **Speichern im Viewer** (nur neuer Build): eigene Story → „…“ → „Auf dem Gerät speichern“, je einmal mit Foto und Video.
- [ ] Story melden. Der Admin entfernt sie.

## 7. Enge Freunde (S17d)

- [ ] Liste bearbeiten: über „Liste bearbeiten“ oder langes Drücken auf „Enge Freunde“. Suche und Hinzufügen funktionieren.
- [ ] A setzt B auf die Liste und teilt eine Story an Enge Freunde. B sieht den grünen Ring und im Viewer das Abzeichen. C sieht die Story nicht.
- [ ] B wird von der Liste entfernt. Die Story verschwindet für B.
- [ ] In einer Enge-Freunde-Story @C erwähnen, wenn C nicht auf der Liste ist: Fehlermeldung beim Teilen.

## 8. Archiv und Highlights (S13)

- [ ] Im Archiv Stories auswählen und daraus ein Highlight anlegen (Titel bis 30 Zeichen).
- [ ] Titelbild setzen, eine Story entfernen, eine Story über den Viewer hinzufügen.
- [ ] Highlight per langem Drücken löschen.
- [ ] Bei privatem Profil sehen Highlights nur Follower.

## 9. Aktivität und Push (S14)

- [ ] Das Herz-Symbol im Community-Tab zeigt einen roten Punkt bei Neuem.
- [ ] Die Liste enthält Follower, Anfragen, Likes, Kommentare, Markierungen, Erwähnungen sowie Story-Likes und -Antworten.
- [ ] Jede Push öffnet den richtigen Screen: Kommentar, Follower, Anfrage, Markierung, Erwähnung, Story-Antwort und Nachrichtenanfrage.
- [ ] Likes werden nicht einzeln gepusht.

## 10. Admin und Moderation

- [ ] Die Karte „KI-Prüfung“ im CEO-Dashboard zeigt Bilder, Videos, Story-Ebenen und Antworten auf Story-Fragen.
- [ ] Freigeben und Entfernen funktionieren. Eine entfernte Datei ist danach wirklich weg (kein Bild mehr in der App).
- [ ] Meldungen für Beitrag, Kommentar und Story kommen im Admin an.

## 11. Recht und Store (S15)

- [ ] Datenschutz und Community-Regeln enthalten die Hinweise zu Beiträgen, Stories und Videos.
- [ ] Berechtigungstexte im System-Dialog lesen sich richtig: Fotos, Fotos hinzufügen, Kamera, Mikrofon.
- [ ] Android 13+ fragt nie nach Foto-Zugriff (System-Auswahl). Nur Android 12 und älter fragt nach Speicherzugriff.

## 12. Ältere App-Version (Rückwärtskompatibilität)

- [ ] **Alter Build mit neuem OTA** (gleiche Version 1.0.11, bekommt das OTA mit): Die App startet. „Neue Story“ zeigt den bisherigen Start mit „Kamera“ und „Aus der Galerie“, ohne Pinsel- und Speichern-Knopf. Kein Absturz, auch nicht beim Öffnen einer Story mit Zeichnung (die Zeichnung fehlt dort einfach).
- [ ] Alles andere (Chats, Profil, Feed, Stories, Sticker) funktioniert im alten Build wie im neuen.

## 13. Logs und Abschluss

- [ ] Railway-Logs von `community-test` während des Tests: keine 500er, kein `PGRST20x`.
- [ ] Alle gefundenen Fehler sind behoben und noch einmal getestet.
- [ ] **Freigabe durch dich:** Merge `claude/social-profile-dev` → `main`. Ich mache den Merge erst nach deinem Okay.
- [ ] Nach dem Merge, vor Prod: entscheiden, wann `SOCIAL_ENABLED` auf `grow-api` an geht. Erst nach den Release-Pflichten unten.

### Weiterhin offen vor dem öffentlichen Release (nicht Teil dieses Checks)
- Account-Löschung in der App (App-Store-Pflicht)
- Altersfreigabe im App Store neu beantworten
- Beta-Testdaten in Prod gezielt löschen
- S17c Musik (Lizenzentscheidung), S21 Teilen erweitern
