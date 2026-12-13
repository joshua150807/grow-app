# B10 – Feed: Kommentar-Vorschau, Beiträge speichern, Entdecken

Stand: 13.12.2026 (umgesetzt, wartet auf Abnahme) · Branch: `claude/peaceful-ritchie-yfm0zc`

## Ziel
Der Community-Feed bekommt die drei Teile, die in R3 bewusst noch fehlten:
1. **Umschalter „Gefolgt · Entdecken“** über dem Feed.
2. **Kommentar-Vorschau** unter jedem Beitrag (wie bei Insta: 1–2 Kommentare, darunter „Alle N Kommentare ansehen“).
3. **Lesezeichen** an jedem Beitrag und eine Liste „Gespeichert“.

Es gibt keine neue native Abhängigkeit, alles geht per OTA-Update. Der Video-Feed (Hauptfeed der App) bleibt unberührt.

## Ausgangslage
- `GET /v1/social/feed` zeigt nur eigene Beiträge und Beiträge von Leuten, denen man folgt (neueste zuerst).
- Beiträge sind erst nach der Prüfung sichtbar (`published`). Kommentare, Likes, Teilen und Melden gibt es schon.
- Die Beitragskarte zeigt heute nur „Alle N Kommentare ansehen“, aber keinen Kommentartext.
- Speichern gibt es noch nicht.
- Entscheidung vom 09.12.: „Entdecken“ zeigt nur Beiträge **öffentlicher** Profile.

## Vorschlag
- **Entdecken:**
  - Nur veröffentlichte Beiträge öffentlicher Profile.
  - Ausgeschlossen: Beiträge von Leuten, denen man schon folgt (die stehen unter „Gefolgt“), eigene Beiträge, Blocks in beide Richtungen, gesperrte Konten, Leute ohne angenommene Community-Regeln.
  - Reihenfolge: beliebte Beiträge der letzten 14 Tage (Likes und Kommentare, neuere zählen mehr), mit Seitenweise-Nachladen.
- **Kommentar-Vorschau:** bis zu 2 Kommentare pro Beitrag, Kommentare von Leuten, denen man folgt, zuerst. Blockierte Personen erscheinen nicht. Ein Tipp öffnet die Kommentare.
- **Speichern:**
  - Lesezeichen an jeder Karte, optimistisch.
  - Nur ich sehe, was ich gespeichert habe; der Autor erfährt es nicht.
  - Liste „Gespeichert“ im eigenen Profil (Raster wie die Beiträge).
  - Wird ein Beitrag gelöscht, ausgeblendet oder der Autor blockiert, verschwindet er aus der Liste.
- **Standard-Tab:** „Gefolgt“. Folgt man noch niemandem, öffnet sich „Entdecken“.

## Technik
- **Migration** (additiv, mit Rückbau-Skript): Tabelle `social_saved_posts` (Person, Beitrag, Zeitpunkt). RLS an, nur das Backend hat Zugriff. Index für die Beliebtheit, falls nötig.
- **API:**
  - `GET /v1/social/feed?view=discover` (alte Builds ohne `view` bekommen weiter „Gefolgt“).
  - Beiträge bekommen additiv `saved_by_me` und `comment_preview: [{ id, author, body, created_at }]`.
  - `PUT` und `DELETE /v1/social/posts/:id/save`, `GET /v1/social/saved`.
  - Ratenlimits wie bei Likes.
- **App:** Umschalter, Lesezeichen, Vorschau in `PostCard`, Bildschirm „Gespeichert“, Leer-, Lade- und Fehlerzustände.
- **Tests:**
  - Integration gegen Postgres 16: Entdecken nur öffentlich und mit allen Ausschlüssen, Vorschau ohne Blockierte, Speichern nur für veröffentlichte und sichtbare Beiträge, Rückbau, kein Zugriff für App-Clients.
  - Unit: Routen und Schemas.
  - App: Normalizer.
  - Screenshots.

## Ausrollen
Migration → Backend → OTA-Update. Alles additiv.

## Fragen
1. **Reihenfolge in Entdecken:** „Beliebt der letzten 14 Tage“ wie oben, oder einfach die neuesten Beiträge?
2. **Gefolgte in Entdecken:** Sollen Beiträge von Leuten, denen man schon folgt, in Entdecken fehlen (wie bei Insta)?
3. **Kommentar-Vorschau:** 2 Kommentare passt, oder lieber nur 1?
4. **Gespeichert:** Reicht eine einfache Liste im eigenen Profil, ohne Sammlungen/Ordner?
5. **Videos:** Sollen Beiträge mit Video in Entdecken auch erscheinen?

## Antworten (13.12.)
1. Ja, die Top-Beiträge der letzten 14 Tage.
2. Wie bei Insta: Beiträge von Leuten, denen man folgt, fehlen in Entdecken.
3. 2 Kommentare pro Beitrag.
4. Einfache Liste ohne Ordner, aber ansehnlich wie bei Insta mit Bildern.
5. Videos erscheinen auch in Entdecken.

## Stand B10 (umgesetzt 13.12.)
- **Migration** `20261228120000_social_saved_posts_discover.sql`: Tabelle `social_saved_posts` (nur Backend) und Index `posts_published_created_idx`. Rückbau: `rollback_social_saved_posts_discover.sql` (läuft vor allen älteren Rückbau-Skripten).
- **API:**
  - `GET /v1/social/feed?view=discover`. Ohne `view` kommt wie bisher „Gefolgt“.
  - Entdecken zeigt nur veröffentlichte Beiträge öffentlicher Profile.
  - Ausgeschlossen: Leute, denen man folgt, eigene Beiträge, Blocks in beide Richtungen, gesperrte Konten, Leute ohne angenommene Regeln.
  - Reihenfolge: erst die letzten 14 Tage nach Beliebtheit (Likes + 2 × Kommentare, sanft nach Alter gewichtet), danach ältere öffentliche Beiträge bis 90 Tage.
  - Blättern mit Positions-Cursor (`o10`, `o20`, …, bis 300).
  - Beiträge im Feed und in der Detailansicht bekommen zusätzlich `saved_by_me` und `comment_preview` (bis zu 2 Kommentare, von Leuten, denen man folgt, zuerst, nie von Blockierten).
  - Fehlt die Tabelle noch (Migration nicht gelaufen), kommen die Beiträge einfach ohne diese Felder; der Feed bricht nicht.
  - `PUT`/`DELETE /v1/social/posts/:id/save` (300/Std.), nur veröffentlichte und für einen sichtbare Beiträge.
  - `GET /v1/social/saved`: eigenes Raster. Beiträge, die gelöscht, privat oder blockiert werden, verschwinden aus der Liste.
- **App:**
  - Umschalter „Gefolgt · Entdecken“ unter den Momenten. Wer nur eigene oder keine Beiträge im Feed hat, landet automatisch auf „Entdecken“.
  - Lesezeichen rechts in der Aktionsleiste (gold, wenn gespeichert), auch in der Beitragsansicht. Bei älterem Backend bleibt es ausgeblendet.
  - Kommentar-Vorschau unter der Beschreibung.
  - Im eigenen Profil dritter Tab „Gespeichert“ (Lesezeichen) als Bilderraster mit „Nur du kannst sehen, was du gespeichert hast.“
- **Tests:** API-Unit 1357 grün, Integration (Community/Social) 256 grün, App 1218 grün. Die Trainingsplan-Integrationstests schlagen in dieser Testumgebung auch ohne B10 fehl (nicht Teil dieses Tickets).

### Manuell testen
1. Konto ohne Gefolgte: Der Feed öffnet „Entdecken“.
2. Beitrag eines öffentlichen Profils mit vielen Likes erscheint vor neueren ohne Likes. Private Profile, Gefolgte und Blockierte tauchen nie auf.
3. Lesezeichen tippen: wird gold. Im eigenen Profil unter „Gespeichert“ erscheint der Beitrag, nach erneutem Tippen ist er weg.
4. Autor stellt sein Profil auf privat: Der Beitrag verschwindet aus „Gespeichert“.
5. Unter einem Beitrag mit Kommentaren stehen bis zu 2, Kommentare von Gefolgten zuerst.
