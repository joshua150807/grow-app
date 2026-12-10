# B5 – Sprachnachrichten

Stand: 10.12.2026 · Branch: `claude/peaceful-ritchie-yfm0zc`

## Ziel
In Direkt- und Gruppenchats Sprachnachrichten aufnehmen, senden und abspielen, so selbstverständlich wie bei WhatsApp. Ohne neue native Abhängigkeit, damit alles per OTA-Update kommt.

## Was es schon gibt
- `expo-audio` ist nativ in der App (Aufnahme und Wiedergabe), die Mikrofon-Berechtigung ist eingetragen (iOS-Text nennt bisher Leitfragen und Videos).
- Upload-Weg aus B4/S11: Upload-Erlaubnis → direkt in den privaten Speicher (R2) → Abschluss auf dem Server (Signatur prüfen, Metadaten entfernen). Der Server kann MP4-Dateien schon lesen (Dauer aus `mvhd`, Metadaten entfernen); eine M4A-Aufnahme ist genau so eine Datei.
- Nachrichtenarten, Melden, Zurückrufen, Weiterleiten, Push und Text für alte Builds aus B2–B4.

## Entscheidungen (Vorschlag)

| Thema | Vorschlag |
|---|---|
| Aufnehmen | Mikrofon-Knopf statt Senden-Knopf, solange das Feld leer ist. **Gedrückt halten** = aufnehmen, loslassen = senden. **Nach links wischen** = verwerfen. **Nach oben wischen** = einrasten (freihändig weiter aufnehmen, dann mit Senden oder Papierkorb beenden). Während der Aufnahme: rote Aufnahme-Anzeige, Zeit, Pegel-Wellenform |
| Kurze Tipper | Unter 1 Sekunde wird nichts gesendet; Hinweis „Zum Aufnehmen gedrückt halten“ |
| Länge | Höchstens **5 Minuten**; bei 4:50 vibriert es kurz, bei 5:00 wird automatisch gesendet (eingerastet) bzw. beim Loslassen gesendet |
| Format | AAC in M4A, Mono, 32 kHz, ca. 48 kbit/s (eine Minute ≈ 360 KB) |
| Abspielen | Blase mit Play/Pause, Wellenform (antippen oder ziehen springt), Dauer bzw. Restzeit, Geschwindigkeit **1× · 1,5× · 2×**. Es spielt immer nur eine Nachricht; folgen weitere Sprachnachrichten derselben Person direkt darauf, laufen sie automatisch weiter. Wiedergabe auch bei Stumm-Schalter (wie WhatsApp) |
| „Angehört“ | Im Direktchat sieht der Absender, ob die Nachricht abgespielt wurde (Mikrofon-Symbol wird gold). In Gruppen nicht. Nur, wenn beide Lesebestätigungen nicht ausgeschaltet haben (gleiche Regel wie B1) |
| Prüfung | **Keine automatische Prüfung** der Aufnahme (die KI-Prüfung kann kein Audio; eine Abschrift wäre teuer und datenschutzrechtlich heikel). Schutz über: nur unter Freunden bzw. nach angenommener Anfrage, Melden und Sperren |
| Nachrichtenanfragen | Sprachnachrichten erst, **nachdem die Anfrage angenommen** wurde (wie Fotos) |
| Halten-Menü | Antworten (Zitat „🎤 Sprachnachricht 0:12“), Reagieren, Weiterleiten, Anpinnen, Für mich löschen, Zurückrufen, Melden. Kein Bearbeiten, kein Kopieren |
| Melden | Die Meldung merkt sich die Aufnahme; der Admin kann sie in der Meldung anhören, auch wenn sie danach zurückgerufen wird |
| Zurückrufen | Die Datei wird gelöscht, außer eine weitergeleitete Kopie oder eine offene Meldung braucht sie noch (wie B4) |
| Datenschutz | Aufnahmen liegen im privaten Speicher, Links gelten 15 Minuten und nur für Chat-Mitglieder. Admins hören eine Aufnahme **nur**, wenn sie gemeldet wurde. Satz in der Datenschutzerklärung ergänzen |
| Kontolöschung | Aufnahmen werden mit dem Konto gelöscht |
| Alte App-Versionen | Sehen „🎤 Sprachnachricht (0:12)“, in Chatliste und Push ebenso |
| Mikrofon-Hinweistext (iOS) | Der bestehende Text funktioniert schon. Er soll mit dem **nächsten nativen Build** um „Sprachnachrichten“ ergänzt werden |

## Technik
- Migration (additiv) mit Rückbau-Skript:
  - `social_media_uploads`: Zweck `chat` erlaubt zusätzlich Art `audio` (`audio/mp4`), Dauer in `duration_ms`.
  - Nachrichtenart `voice`: Tabelle `community_message_voice` (Nachricht, Upload, Dauer, Wellenform als 48 Werte 0–100). Nur für das Backend.
  - `community_send_voice(user, chat, client_id, upload_id, waveform)`: dieselben Prüfungen wie beim Text (Mitgliedschaft, Freundschaft/angenommene Anfrage, Blockierung, Sperre, Ratenlimit), Upload gehört dem Absender, ist fertig, Art `audio`, unbenutzt. Idempotent.
  - „Angehört“: Tabelle `community_voice_plays` (Nachricht, Person, Zeit) bzw. Spalte, nur im Direktchat ausgewertet.
  - Weiterleiten, Melden (Snapshot mit Upload-ID) und Zurückrufen erweitert.
- API:
  - `POST /v1/social/media/uploads` mit `purpose: 'chat', content_type: 'audio/mp4'` (höchstens 5 MB).
  - Abschluss: Signatur (`ftyp` M4A/MP4, nur Audiospur), Dauer aus der Datei (1 s – 5 min, sonst Fehler), Metadaten entfernen. Keine KI-Prüfung, Status direkt „fertig“.
  - `POST /v1/conversations/:id/messages` mit `kind: 'voice', upload_id, waveform`.
  - `POST /v1/conversations/:id/messages/:messageId/played`.
  - Nachrichten liefern `voice: { url, duration_ms, waveform, played }`, für alte Builds `body = "🎤 Sprachnachricht (0:12)"`.
  - Push: „🎤 Sprachnachricht (0:12)“.
- App:
  - Mikrofon-Knopf mit Halten/Wischen/Einrasten (`gesture-handler`, schon da), Aufnahme mit `expo-audio` (Pegel für die Wellenform), Haptik beim Start (`expo-haptics`, schon da).
  - Senden wie bei Fotos: sofort als Blase mit „Wird gesendet …“, Upload, dann senden; „Erneut senden“ bei Fehlern.
  - Sprach-Blase mit Wiedergabe, Geschwindigkeit, Springen; ein zentraler Player für den Chat (nur eine Nachricht gleichzeitig, automatisch weiter).
  - Admin: Meldungen von Sprachnachrichten mit Player.
- Tests:
  - Integrationstests gegen Postgres 16: Rechte, Anfragen, fremde/benutzte Uploads, Dauer-Grenzen, Angehört nur im Direktchat und mit Lesebestätigungen, Zurückrufen, Weiterleiten, Melden, Rückbau.
  - Unit-Tests: M4A-Prüfung und Dauer, Schemas, Push-Text.
  - App-Tests: Normalizer, Wellenform-Verdichtung, Zeitformat, Wischen-Logik.
  - Danach Screenshots (Web-Vorschau mit Testdaten).

## Fragen
1. **Keine automatische Prüfung** der Aufnahmen, Schutz über Freundschaft/Anfrage, Melden und Sperren – passt das?
2. **Höchstens 5 Minuten** pro Sprachnachricht – oder kürzer/länger?
3. Aufnehmen **wie bei WhatsApp** (halten, nach links verwerfen, nach oben einrasten) – oder lieber einfach antippen zum Starten und Stoppen?
4. **„Angehört“** (goldenes Mikrofon) im Direktchat – soll das rein?
5. Mikrofon-Hinweistext für iOS erst mit dem **nächsten nativen Build** anpassen – in Ordnung?
