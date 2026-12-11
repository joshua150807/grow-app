# B6 – GIFs im Chat

Stand: 11.12.2026 (Plan, Fragen offen) · Branch: `claude/peaceful-ritchie-yfm0zc`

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

## Entscheidungen (Vorschlag)

| Thema | Vorschlag |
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
  - `GET /v1/gifs/trending?cursor=` und `GET /v1/gifs/search?q=&cursor=` als Proxy zu GIPHY mit festem `rating`.
  - Kurzer Zwischenspeicher (5 Min.) für gleiche Anfragen und ein Ratenlimit pro Person, damit der Schlüssel nicht ausgeschöpft wird.
  - Antwort: `{ gifs: [{ id, title, preview, full }], next_cursor }`.
  - `POST /v1/conversations/:id/messages` mit `kind: 'gif', gif_id`. Ist GIPHY nicht erreichbar, kommt `503 GIF_UNAVAILABLE`; ein abgelehntes GIF gibt `422 GIF_NOT_ALLOWED`.
  - `GET /v1/community/me` liefert zusätzlich `gifs_enabled` (additiv), damit die App den Eintrag nur zeigt, wenn ein Schlüssel eingerichtet ist.
  - Nachrichten liefern `gif: { id, url, preview_url, width, height, title }`, für alte Builds `body = "GIF"`. Push: „GIF“.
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

## Fragen
1. **GIPHY** als Anbieter (Tenor ist abgeschaltet, Klipy hat Werbung) – passt das? Du müsstest das GIPHY-Konto anlegen.
2. Jugendschutz-Stufe: **`pg`** (empfohlen), **`g`** (nur völlig harmlose GIFs, deutlich weniger Auswahl) oder **`pg-13`**?
3. GIF-Bilder **direkt von GIPHY laden** (empfohlen; IP-Adresse geht an GIPHY, Satz in der Datenschutzerklärung) – oder alles über unser Backend durchreichen (mehr Kosten und Last, und GIPHYs Bedingungen erlauben das womöglich nicht)?
4. Nur **GIFs** – oder auch GIPHY-**Sticker** (freigestellte, animierte Bilder)?
5. GIFs **nur im Chat** – oder später auch in Kommentaren und Stories (eigenes Ticket)?
