# B6 – GIFs im Chat

Stand: 11.12.2026 (umgesetzt, wartet auf Abnahme) · Branch: `claude/peaceful-ritchie-yfm0zc`

## Ziel
In Direkt- und Gruppenchats GIFs suchen und senden, wie bei WhatsApp. Der Schlüssel des Anbieters liegt nur im Backend, ein Jugendschutz-Filter ist immer aktiv. Ohne neue native Abhängigkeit, damit alles per OTA-Update kommt.

## Ausgangslage
- **Tenor gibt es nicht mehr:** Google hat seit dem 13.01.2026 keine neuen Schlüssel mehr vergeben und die Tenor-API am 30.06.2026 abgeschaltet.
- **GIPHY** ist der größte verbleibende Anbieter.
  - Jeder Schlüssel startet als Test-Schlüssel mit 100 Abrufen pro Stunde. Für die echte App muss man im GIPHY-Dashboard einen Produktions-Schlüssel beantragen. Dafür will GIPHY Screenshots des Hinweises „Powered by GIPHY“ sehen.
  - Bedingungen:
    - „Powered by GIPHY“ muss sichtbar sein.
    - Trends dürfen nicht umsortiert oder gefiltert werden.
    - GIPHY-Inhalte dürfen nicht mit Inhalten anderer Anbieter gemischt werden.
  - Der Jugendschutz läuft über den Parameter `rating` (`g`, `pg`, `pg-13`, `r`).
- **Klipy** (von früheren Tenor-Leuten) finanziert sich über Werbung und Umsatzbeteiligung. Laut AGENTS.md gibt es vor dem öffentlichen Release keine Werbung, darum ist Klipy keine Option.
- **App:** React Natives `Image` spielt animierte GIFs auf iOS ab, auf Android über die GIF-Unterstützung der Expo-Vorlage. Das prüfe ich auf einem Android-Gerät; `expo-video` wäre der Ausweichweg für MP4-Varianten.
- **Wiederverwendung:** Nachrichtenarten, Halten-Menü, Melden, Weiterleiten und Push gibt es schon aus B2–B5.

## Entscheidungen

| Thema | Entscheidung |
|---|---|
| Anbieter | **GIPHY**, Schlüssel nur im Backend (`GIPHY_API_KEY`). Ohne Schlüssel ist GIF in der App ausgeblendet. Der Produktions-Schlüssel muss über dein GIPHY-Konto beantragt werden; ich liefere die Screenshots dafür |
| Jugendschutz | Feste Stufe **`pg`** im Backend für Suche, Trends und beim Senden. Die App kann sie nicht ändern. Zusätzlich eine kleine Sperrliste für Suchbegriffe (z. B. Drogen, Gewalt, Sex) |
| Einstieg | Im „+“-Menü neben Kamera/Fotos ein Eintrag **„GIF“**. Es öffnet sich ein Blatt mit Suchfeld, Trends als zweispaltigem Raster und „Powered by GIPHY“. Antippen sendet das GIF sofort, wie bei WhatsApp |
| Suche | Deutsch (`lang=de`), 24 Ergebnisse pro Seite, Nachladen beim Scrollen, kurze Verzögerung beim Tippen |
| Darstellung | GIF-Blase ohne Rahmen in passender Größe (max. ca. 220 px breit), Uhrzeit darüber. Antippen öffnet groß. Im Raster und in der Blase werden die kleinen GIPHY-Varianten geladen (spart Datenvolumen) |
| Senden | Die App schickt nur die GIPHY-ID. Das Backend holt das GIF selbst bei GIPHY (prüft dabei die Jugendschutz-Stufe) und speichert Links und Größe. Die App kann also keine fremden Links unterschieben |
| Nachrichtenanfragen | GIFs erst nach angenommener Anfrage (wie Fotos und Sprachnachrichten) |
| Halten-Menü | Antworten (Zitat „GIF“), Reagieren, Weiterleiten, Anpinnen, Für mich löschen, Zurückrufen, Melden. Kein Bearbeiten, kein Kopieren |
| Melden | Die Meldung merkt sich den GIF-Link; Admins sehen das GIF in der Meldung |
| Entfernt GIPHY ein GIF später | Die Blase zeigt „GIF nicht mehr verfügbar“ |
| Datenschutz | Suche läuft über unser Backend, GIPHY sieht also keine Suchbegriffe einzelner Personen. Die GIF-Bilder selbst lädt die App direkt von GIPHY (deren Server sehen dabei die IP-Adresse). Satz in der Datenschutzerklärung ergänzen |
| Alte App-Versionen | Sehen „GIF“ als Text, in Chatliste und Push ebenso |

## Technik
- **Migration** (additiv) mit Rückbau-Skript:
  - Nachrichtenart `gif`.
  - Tabelle `community_message_gifs`: Nachricht, Anbieter, GIF-ID, Titel, Links für Blase/Vorschau/Groß, Breite/Höhe. Nur für das Backend.
  - `community_send_gif(...)`: dieselben Prüfungen wie beim Text (Mitgliedschaft, Freundschaft bzw. angenommene Anfrage, Blockierung, Sperre). Idempotent über die Client-ID.
  - Weiterleiten, Melden (Snapshot mit Link) und Zurückrufen erweitert.
- **API:**
  - `GET /v1/gifs?type=gif|sticker&q=&cursor=` als Proxy zu GIPHY mit festem `rating`: ohne `q` Trends, mit `q` Suche (ein Endpunkt statt `/trending` und `/search`).
  - Kurzer Zwischenspeicher (5 Min.) für gleiche Anfragen und ein Ratenlimit pro Person, damit der Schlüssel nicht ausgeschöpft wird.
  - Antwort: `{ gifs: [{ id, type, title, url, preview_url, large_url, width, height }], next_cursor }`.
  - `POST /v1/conversations/:id/messages` mit `kind: 'gif', gif_id`. Ist GIPHY nicht erreichbar, kommt `503 GIF_UNAVAILABLE`; ein abgelehntes GIF gibt `422 GIF_NOT_ALLOWED`.
  - `GET /v1/gifs/status` → `{ gifs: { enabled } }`, damit die App den Eintrag nur zeigt, wenn ein Schlüssel eingerichtet ist (eigener Endpunkt statt eines Felds in `/v1/community/me`).
  - Nachrichten liefern `gif: { id, type, title, url, preview_url, large_url, width, height }`, für alte Builds `body = "GIF"` bzw. `"Sticker"`. Push: „hat ein GIF gesendet“ / „hat einen Sticker gesendet“.
- **App:**
  - GIF-Blatt (Suche, Raster, Nachladen, „Powered by GIPHY“).
  - Senden sofort als Blase mit „Wird gesendet …“, „Erneut senden“ bei Fehlern.
  - GIF-Blase und Vollbild. Admin-Meldung mit Vorschau.
- **Tests:**
  - Unit: GIPHY-Antworten zuordnen, fester Jugendschutz, Sperrliste, Zwischenspeicher, Ratenlimit, Schemas, Push-Text, ohne Schlüssel ausgeblendet.
  - Integration gegen Postgres 16: Senden, Anfragen, Blockierung, Weiterleiten, Zurückrufen, Melden, Sperre für App-Clients, Rückbau.
  - App-Tests: Normalizer, Raster-Aufteilung, Suchverzögerung.
  - Screenshots in der Web-Vorschau mit Test-GIFs (ohne echten Schlüssel).

## Was du machen musst
1. Auf developers.giphy.com ein Konto anlegen, eine App „Grow“ erstellen und den Schlüssel als `GIPHY_API_KEY` im Backend hinterlegen (Test-Schlüssel reicht zum Ausprobieren).
2. Vor dem Release den Produktions-Schlüssel beantragen (Screenshots liefere ich).

## Antworten (11.12.)
1. GIPHY: ja.
2. Jugendschutz: Standard **`pg`**, im Backend über `GIPHY_RATING` (`g`, `pg`, `pg-13`) jederzeit änderbar. `r` ist nicht erlaubt. Die Stufen bei GIPHY:
   - `g`: überall öffentlich unbedenklich. Sehr harmlos, aber deutlich weniger Auswahl.
   - `pg`: häufig öffentlich zu sehen, aber nicht ganz so breit akzeptiert (leichte Gesten, Anspielungen, Cartoon-Gewalt). **Empfohlen.**
   - `pg-13`: sieht man meist nur, wenn man danach sucht (anzügliche Inhalte, leichte Schimpfwörter, Anspielungen auf Drogen/Gewalt).
   - `r`: verstörende/explizite Inhalte. Ausgeschlossen.
3. GIF-Bilder direkt von GIPHY laden (Satz in der Datenschutzerklärung nötig, siehe unten).
4. GIFs **und** Sticker (Reiter „GIFs | Sticker“ im Blatt).
5. Nur im Chat.

## Stand B6
- **Backend:**
  - Migration `20261224120000_community_chat_gifs.sql` mit Rückbau `docs/community/rollback_community_chat_gifs.sql`. Der Rückbau läuft vor dem von B5.
  - `gifProvider.ts`: GIPHY-Abrufe mit festem `rating`, Sperrliste für Suchbegriffe, 5 Min. Zwischenspeicher, 5 s Timeout.
  - Endpunkte `GET /v1/gifs/status`, `GET /v1/gifs` (60 pro Minute und Person) und `kind: 'gif'` beim Senden.
  - Push, Melden (GIF-Link im Snapshot, Vorschau für Admins), Weiterleiten, Zurückrufen.
- **App:**
  - „GIF“ im „+“-Menü, nur wenn das Backend einen Schlüssel hat.
  - GIF-Blatt mit Reitern, Suche (350 ms Verzögerung), zweispaltigem Raster, Nachladen beim Scrollen und „Powered by GIPHY“.
  - GIF-Blase ohne Rahmen; Sticker sind transparent. Antippen öffnet groß. Ist ein GIF entfernt, steht dort „GIF nicht mehr verfügbar“.
  - Optimistisches Senden mit Wiederholen.
- **Tests:**
  - API: Unit 1327 grün; Integration Community/Social 228 grün.
  - App: 1208 grün.
- **Reihenfolge beim Ausrollen:** Migration → Backend (mit `GIPHY_API_KEY`) → OTA-Update. Ohne Schlüssel bleibt GIF in der App ausgeblendet.

## Manuell testen
1. Ohne `GIPHY_API_KEY`: Im „+“-Menü steht kein „GIF“; `GET /v1/gifs/status` liefert `enabled: false`.
2. Mit Schlüssel: „+“ → „GIF“. Trends erscheinen. Suche „jubel“ liefert Ergebnisse, Reiter „Sticker“ zeigt Sticker.
3. GIF antippen: Es erscheint sofort im Chat. Beim Gegenüber kommt der Push „hat ein GIF gesendet“, in der Chatliste steht „GIF“.
4. Halten: Antworten (Zitat „GIF“), Reagieren, Weiterleiten, Anpinnen, Zurückrufen, Melden gehen; Bearbeiten und Kopieren fehlen.
5. Gesperrten Begriff suchen (z. B. „porn“): Es kommen keine Ergebnisse.
6. Offene Nachrichtenanfrage: GIF senden wird abgelehnt.
7. GIF melden: Im Admin-Dashboard ist das GIF in der Meldung zu sehen.
8. Android-Gerät: GIFs bewegen sich in Blase und Raster.

## Was du für B6 noch tun musst
1. Auf developers.giphy.com ein Konto und eine App „Grow“ anlegen. Den Schlüssel als `GIPHY_API_KEY` im Backend setzen; optional `GIPHY_RATING` (Standard `pg`).
2. Vor dem Release im GIPHY-Dashboard den Produktions-Schlüssel beantragen. Die Screenshots mit „Powered by GIPHY“ liegen in der Web-Vorschau vor.
3. In der Datenschutzerklärung ergänzen, z. B.: „Für GIFs und Sticker im Chat nutzen wir GIPHY (GIPHY, Inc., USA). Suchanfragen laufen über unsere Server; die GIF-Bilder werden direkt von GIPHY geladen, dabei wird deine IP-Adresse an GIPHY übermittelt.“

## Fragen (beantwortet)
1. **GIPHY** als Anbieter (Tenor ist abgeschaltet, Klipy hat Werbung) – passt das? Du müsstest das GIPHY-Konto anlegen.
2. Jugendschutz-Stufe: **`pg`** (empfohlen), **`g`** (nur völlig harmlose GIFs, deutlich weniger Auswahl) oder **`pg-13`**?
3. GIF-Bilder **direkt von GIPHY laden** (empfohlen; IP-Adresse geht an GIPHY, Satz in der Datenschutzerklärung) – oder alles über unser Backend durchreichen (mehr Kosten und Last, und GIPHYs Bedingungen erlauben das womöglich nicht)?
4. Nur **GIFs** – oder auch GIPHY-**Sticker** (freigestellte, animierte Bilder)?
5. GIFs **nur im Chat** – oder später auch in Kommentaren und Stories (eigenes Ticket)?
