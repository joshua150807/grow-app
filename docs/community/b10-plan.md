# B10 – Feed: Kommentar-Vorschau, Beiträge speichern, Entdecken

Stand: 13.12.2026 (Plan, Fragen offen) · Branch: `claude/peaceful-ritchie-yfm0zc`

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
