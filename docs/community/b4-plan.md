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

## Entscheidungen (Vorschlag)

| Thema | Vorschlag |
|---|---|
| Auswahl | „+“ → **Kamera** (System-Kamera) oder **Fotos** (Mediathek). Vor dem Senden eine Vorschau mit Feld „Bildunterschrift …“ und Senden-Knopf |
| Mehrere Fotos | Bis zu **10 Fotos auf einmal**, jedes wird als eigene Nachricht gesendet (kein Album-Raster in V1) |
| Größe | Die App verkleinert vor dem Upload auf höchstens 2048 px (JPEG). Das spart Daten und geht schneller |
| Prüfung | Jedes Foto wird **vor dem Zustellen** von der KI geprüft. **Blockiert**: wird nicht gesendet („Dieses Foto verstößt gegen die Community-Regeln“). **Freigegeben**: wird sofort zugestellt |
| Wenn die KI unsicher oder nicht erreichbar ist | Das Foto **wartet auf einen Admin**. Der Absender sieht es mit „Wird geprüft“, die anderen sehen es erst nach der Freigabe. Lehnt der Admin ab, verschwindet es mit Hinweis beim Absender |
| Nachrichtenanfragen | Fotos erst, **nachdem die Anfrage angenommen** wurde (Schutz vor ungefragten Bildern von Fremden) |
| Anzeige im Chat | Bild in der Blase (abgerundet, Seitenverhältnis bleibt), darunter die Bildunterschrift. Tippen öffnet den **Vollbildmodus** (Zoomen mit zwei Fingern, nach unten wischen schließt) |
| Speichern in der Galerie | **Noch nicht** in B4. Der iOS-Hinweistext für das Speichern nennt nur „eigene Stories“ und lässt sich erst mit dem nächsten nativen Build ändern. Bis dahin kein „Speichern“-Knopf |
| Halten-Menü | Antworten (Zitat zeigt Mini-Vorschau „Foto“), Reagieren, Weiterleiten (ohne neue Prüfung, gleiche Datei), Anpinnen, Für mich löschen, Zurückrufen, Melden. **Bearbeiten** nur für die Bildunterschrift, wie bei Text 15 Minuten |
| Melden | Die Meldung enthält das Foto, damit der Admin es sehen kann, auch wenn es danach zurückgerufen wird |
| Zurückrufen | Die Datei wird gelöscht. Gibt es eine offene Meldung, bleibt sie bis zur Entscheidung des Admins |
| Datenschutz | Fotos liegen im privaten Speicher, Links gelten nur 15 Minuten und nur für Chat-Mitglieder. Admins sehen Chat-Fotos **nur**, wenn die KI sie markiert hat oder sie gemeldet wurden. Das kommt als Satz in die Datenschutzerklärung |
| Kontolöschung | Fotos werden mit dem Konto gelöscht (wie bei Beiträgen) |
| Alte App-Versionen | Sehen statt des Fotos den Text „📷 Foto“ (bzw. die Bildunterschrift), in der Chatliste ebenso |

## Technik
- Migration (additiv):
  - `social_media_uploads.purpose` erlaubt zusätzlich `'chat'`.
  - Neue Nachrichtenart `image`: `messages.upload_id` (verweist auf den Upload), Bildunterschrift in `body` (bis 1000 Zeichen).
  - Zustellung erst mit Freigabe: `messages.held_at` (Foto wartet auf Prüfung). Gehaltene Fotos sieht nur der Absender; sie zählen nicht für Ungelesen, Push oder Chatliste der anderen.
  - Funktion `community_send_image(user, conversation, client_id, upload_id, caption)`: prüft Mitgliedschaft, Freundschaft bzw. angenommene Anfrage, Blockierung, Sperre und dass der Upload dem Absender gehört, `ready` ist, Zweck `chat` hat und noch nicht benutzt wurde. Idempotent über `client_message_id`.
  - Admin-Entscheid (Freigeben/Ablehnen) gibt gehaltene Nachrichten frei bzw. entfernt sie.
- API:
  - `POST /v1/social/media/uploads` mit `purpose: 'chat'` (bestehende Route).
  - `POST /v1/conversations/:id/messages` mit `kind: 'image', upload_id, body?`.
  - Nachrichten liefern `image: { url, thumb_url, width, height, status: 'ready' | 'in_review' }` (signierte Links, 15 Minuten) und für alte Builds `body = Bildunterschrift oder „📷 Foto“`.
  - Push: „📷 Foto“ bzw. Bildunterschrift; erst bei Zustellung.
- App:
  - „+“-Menü im Eingabefeld.
  - Vorschau-Blatt mit Bildunterschrift und Fortschritt.
  - Sendewarteschlange: verkleinern → Upload → abschließen → senden. Bei Fehler „Erneut senden“.
  - Foto-Blase.
  - Vollbild-Ansicht (`gesture-handler`, schon da).
  - Abgelaufene Links werden beim Nachladen erneuert.
- Tests:
  - Integrationstests gegen Postgres 16: Rechte, Anfragen, fremde/benutzte/blockierte Uploads, gehaltene Fotos unsichtbar für andere, Freigabe/Ablehnung, Zurückrufen, Weiterleiten, Rückbau.
  - Route-Tests.
  - App-Tests für Normalizer, Warteschlange und Vorschau-Text.
  - Danach Screenshots.

## Fragen
1. Ist die KI unsicher oder nicht erreichbar: Soll das Foto **auf einen Admin warten** (Vorschlag, sicher, kann aber dauern)? Oder **sofort zugestellt, aber verschwommen** mit „Tippen zum Ansehen“?
2. Fotos in **Nachrichtenanfragen erst nach dem Annehmen** – passt das?
3. **Bis zu 10 Fotos auf einmal, jedes als eigene Nachricht** – oder lieber gleich ein Album (Raster) in einer Nachricht?
4. **„Speichern“ erst mit dem nächsten nativen Build** – in Ordnung?
