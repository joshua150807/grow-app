# B4 – Fotos und Kamera im Chat

Stand: 10.12.2026 · Teil des [Community-Redesigns](./redesign-plan.md) · Branch `claude/peaceful-ritchie-yfm0zc`

## Ziel
Im Chat lassen sich Fotos senden: aus der Mediathek oder direkt mit der Kamera, mit optionaler Bildunterschrift. Jedes Foto wird vor dem Zustellen automatisch geprüft. Fotos lassen sich melden, zurückrufen, weiterleiten und im Vollbild ansehen.

Das „+“ im Eingabefeld kommt damit (in R2 zurückgestellt): **Kamera** und **Fotos**. Platz für „Später senden“ bleibt.

## Was es schon gibt (aus dem Feed, S2/S11)
- `social_media_uploads` (Backend-only): Upload direkt in den privaten R2-Speicher über eine kurzlebige Upload-URL, danach `…/complete`.
- Beim Abschließen prüft das Backend Größe und Dateityp (Signatur), rechnet das Bild neu (Anzeige + Vorschaubild, **ohne Metadaten wie Ort**) und lässt es von der KI prüfen.
- Ergebnis: `approved`, `pending_review` (KI unsicher **oder nicht erreichbar**, fail-closed) oder `blocked`.
- Limits: 15 MB, 20 offene Uploads, 150 Uploads pro Tag.
- Admin-Warteschlange „Zur Prüfung / Automatisch blockiert“ im Dashboard.
- In der App sind `expo-image-picker`, `expo-camera` und `expo-image-manipulator` schon nativ enthalten, also geht **alles per OTA-Update**.

## Entscheidungen (beantwortet 10.12.)

Antworten auf die Plan-Fragen: 1. „mach es wie bei WhatsApp“ · 2. Fotos in Anfragen erst nach dem Annehmen · 3. gleich ein Album · 4. Speichern mit dem nächsten nativen Build.

| Thema | Entscheidung |
|---|---|
| Auswahl | „+“ links neben dem Eingabefeld → **Kamera** (System-Kamera) oder **Fotos** (Mediathek, Mehrfachauswahl in Tipp-Reihenfolge). Danach eine Vorschau wie bei WhatsApp: großes Foto, Leiste mit allen Fotos (antippen, entfernen, „+“ für mehr), eine Bildunterschrift, Senden |
| Album | Bis zu **10 Fotos in einer Nachricht**, im Chat als Raster wie bei WhatsApp: 1 groß · 2 nebeneinander · 1 groß über 2 · ab 4 ein 2×2-Raster mit „+N“ |
| Größe | Die App verkleinert vor dem Upload auf höchstens 1440 px (JPEG, dieselbe Funktion wie bei Beiträgen). Der Server kodiert neu und entfernt Metadaten (Ort, Gerät) |
| Prüfung („wie bei WhatsApp“: kein Warten) | Jedes Foto prüft die KI direkt nach dem Upload. **Blockiert**: wird nicht gesendet; der Absender bekommt „… verstößt gegen die Community-Regeln und wurde nicht gesendet“ (bei Alben werden nur die blockierten Fotos weggelassen). **Freigegeben**: sofort sichtbar. **Unsicher oder KI nicht erreichbar**: wird **sofort zugestellt, aber verschwommen** mit „Tippen zum Ansehen“ und landet danach in der Admin-Warteschlange („Chat-Foto“). Gibt der Admin es frei, ist es normal sichtbar; entfernt er es, steht dort „Foto entfernt“. Der Absender sieht seine eigenen Fotos nie verschwommen |
| Nachrichtenanfragen | Fotos erst, **nachdem die Anfrage angenommen** wurde (Schutz vor ungefragten Bildern von Fremden). Das „+“ erscheint vorher nicht |
| Anzeige im Chat | Raster in der Blase, darunter die Bildunterschrift; ohne Bildunterschrift steht die Uhrzeit auf dem Foto. Beim Senden zeigt die Blase sofort die Fotos vom Gerät mit Fortschritt („2 / 5“) |
| Vollbild | Tippen öffnet die Vollbildansicht: wischen zur Seite oder Leiste unten für das nächste Foto, „2 / 5“ oben, mit zwei Fingern oder Doppeltipp zoomen, nach unten wischen schließt, einmal tippen blendet die Leisten aus |
| Speichern in der Galerie | Kommt mit dem **nächsten nativen Build** (der iOS-Hinweistext muss dafür geändert werden). Bis dahin kein „Speichern“-Knopf |
| Halten-Menü | Antworten (Zitat „📷 Foto“ bzw. „📷 Bildunterschrift“), Reagieren, Weiterleiten (ganzes Album, ohne neue Prüfung, gleiche Dateien), Anpinnen, Für mich löschen, Zurückrufen, Melden. **Bearbeiten** ändert die Bildunterschrift, wie bei Text 15 Minuten |
| Melden | Die Meldung merkt sich die Fotos, damit der Admin sie sehen kann, auch wenn sie danach zurückgerufen werden |
| Zurückrufen | Die Dateien werden gelöscht, außer eine weitergeleitete Kopie nutzt sie noch oder eine offene Meldung braucht sie (dann nach der Entscheidung des Admins) |
| Datenschutz | Fotos liegen im privaten Speicher, Links gelten nur 15 Minuten und nur für Chat-Mitglieder. Admins sehen Chat-Fotos **nur**, wenn die KI unsicher war oder sie gemeldet wurden. Das kommt als Satz in die Datenschutzerklärung |
| Kontolöschung | Fotos werden mit dem Konto gelöscht (wie bei Beiträgen) |
| Alte App-Versionen | Sehen statt der Fotos den Text „📷 Foto“ / „📷 3 Fotos“ bzw. die Bildunterschrift, in der Chatliste und im Push ebenso |

## Technik (umgesetzt)
- Migration `20261222120000_community_chat_images.sql` (additiv), Rückbau `rollback_community_chat_images.sql` (vor dem B3-Rückbau ausführen; Dateien in R2 bleiben liegen):
  - `social_media_uploads.purpose` erlaubt zusätzlich `'chat'`, `messages.kind` zusätzlich `'image'`.
  - Tabelle `community_message_images` (Nachricht, Position 0–9, Upload), nur für das Backend (RLS an, keine Rechte für `anon`/`authenticated`).
  - `community_send_images(user, chat, client_id, upload_ids[], caption)`: Mitgliedschaft, Freundschaft bzw. angenommene Anfrage, Blockierung, Sperre, Ratenlimit; jeder Upload gehört dem Absender, ist `ready`, Zweck `chat`, Art Bild, nicht blockiert und noch unbenutzt (sonst `CHAT_IMAGE_UNUSABLE`). Idempotent über `client_message_id`.
  - Weiterleiten und Bearbeiten (Bildunterschrift) erweitert; Meldungen speichern `image_upload_ids` im Snapshot.
- API:
  - `POST /v1/social/media/uploads` mit `purpose: 'chat'` (nur Bilder).
  - `POST /v1/conversations/:id/messages` mit `kind: 'image', upload_ids: [1–10], body?` (Bildunterschrift, bis 1000 Zeichen).
  - Nachrichten liefern `images: [{ id, url, thumb_url, width, height, state: 'visible' | 'sensitive' | 'removed' }]` (signierte Links, 15 Minuten), `caption` und für alte Builds `body` = Bildunterschrift oder „📷 Foto“.
  - Push „📷 Bildunterschrift“ bzw. „📷 Foto“ / „📷 3 Fotos“.
  - Admin-Warteschlange zeigt gesendete unsichere Chat-Fotos, bis entschieden ist; Meldungen zeigen die Fotos als Vorschau.
- App: `AttachMenu`, `ImageSendPreview`, `AlbumGrid`, `ChatImageViewer`, Sendeweg in `useChat.sendImages` (3 Uploads gleichzeitig, fertige Uploads bleiben für „Erneut senden“ erhalten), `utils/chatImages.js`. Lädt ein Foto nicht (Link abgelaufen), wird die Seite um die Nachricht neu geladen.

## Stand B4 (10.12.)
- Fertig: Backend, App, Admin-Anzeige („Chat-Foto“ in der Warteschlange, Foto-Meldungen mit Vorschau).
- Tests: API-Unit 1288 ✓, Integration (Postgres 16) 215 ✓, Mobile 1192 ✓, Typecheck ✓.
- Bekannte Grenzen:
  - Fotos lassen sich nicht als Antwort senden (die Antwortleiste bleibt für die nächste Textnachricht stehen).
  - Eine fehlgeschlagene Foto-Nachricht lässt sich nach dem Schließen des Chats nicht mehr erneut senden, nur verwerfen.
  - Sehr alte Seiten im Chat erneuern abgelaufene Links erst, wenn ein Foto nicht lädt.
- Reihenfolge beim Ausrollen: Migration → Backend → OTA-Update.
- Für den nächsten nativen Build: Speichern in der Galerie, iOS-Hinweistexte (Fotos/Kamera für Chats, Speichern).
- Datenschutzerklärung: Satz zu Chat-Fotos ergänzen (privater Speicher, KI-Prüfung, Admins sehen nur unsichere oder gemeldete Fotos).

## Testanweisung (manuell)
1. Mit zwei befreundeten Konten: „+“ → Fotos → 3 Fotos wählen, Bildunterschrift, senden → beim anderen Konto erscheint ein Album, Push „📷 …“.
2. Kamera: ein Foto aufnehmen und senden.
3. Ein Foto, das die KI als unsicher einstuft (oder KI-Schlüssel entfernen): beim Empfänger verschwommen, „Tippen zum Ansehen“; im Dashboard unter Moderation als „Chat-Foto“; Freigeben → normal, Entfernen → „Foto entfernt“.
4. Halten: Weiterleiten, Bildunterschrift bearbeiten, Zurückrufen, Melden (Meldung zeigt die Fotos).
5. Nachrichtenanfrage: vor dem Annehmen gibt es kein „+“.
6. Alte App-Version: sieht „📷 3 Fotos“ statt des Albums.
