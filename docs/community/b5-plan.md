# B5 – Sprachnachrichten

Stand: 11.12.2026 (umgesetzt, wartet auf Abnahme) · Branch: `claude/peaceful-ritchie-yfm0zc`

## Ziel
In Direkt- und Gruppenchats Sprachnachrichten aufnehmen, senden und abspielen, so selbstverständlich wie bei WhatsApp. Ohne neue native Abhängigkeit, damit alles per OTA-Update kommt.

## Was es schon gibt
- `expo-audio` ist nativ in der App (Aufnahme und Wiedergabe), die Mikrofon-Berechtigung ist eingetragen (iOS-Text nennt bisher Leitfragen und Videos).
- Upload-Weg aus B4/S11: Upload-Erlaubnis → direkt in den privaten Speicher (R2) → Abschluss auf dem Server (Signatur prüfen, Metadaten entfernen). Der Server kann MP4-Dateien schon lesen (Dauer aus `mvhd`, Metadaten entfernen); eine M4A-Aufnahme ist genau so eine Datei.
- Nachrichtenarten, Melden, Zurückrufen, Weiterleiten, Push und Text für alte Builds aus B2–B4.

## Entscheidungen (abgestimmt am 10.12.)

| Thema | Vorschlag |
|---|---|
| Aufnehmen | Mikrofon-Knopf statt Senden-Knopf, solange das Feld leer ist. **Gedrückt halten** = aufnehmen, loslassen = senden. **Nach links wischen** = verwerfen. **Nach oben wischen** = einrasten (freihändig weiter aufnehmen, dann mit Senden oder Papierkorb beenden). Während der Aufnahme: rote Aufnahme-Anzeige, Zeit, Pegel-Wellenform |
| Kurze Tipper | Unter 1 Sekunde wird nichts gesendet; Hinweis „Zum Aufnehmen gedrückt halten“ |
| Länge | Höchstens **10 Minuten**; bei 9:50 vibriert es kurz und die Zeit wird rot, bei 10:00 wird automatisch gesendet |
| Format | AAC in M4A, Mono, 44,1 kHz, ca. 48 kbit/s (eine Minute ≈ 360 KB, 10 Minuten ≈ 3,6 MB) |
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
  - `POST /v1/social/media/uploads` mit `purpose: 'chat', content_type: 'audio/mp4'` (höchstens 10 MB).
  - Abschluss: Signatur (`ftyp` M4A/MP4, nur Audiospur), Dauer aus der Datei (mind. 0,3 s; über 10 min → `MEDIA_AUDIO_TOO_LONG`), Metadaten entfernen. Keine KI-Prüfung, Status direkt „fertig“.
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

## Antworten (10.12.)
1. Ja, keine automatische Prüfung.
2. **10 Minuten.**
3. Wie bei WhatsApp.
4. Ja, „Angehört“ im Direktchat.
5. Ja, iOS-Text mit dem nächsten nativen Build.

## Stand B5 (11.12.)
- Backend (Commit „Community B5: voice messages backend“): Migration `20261223120000_community_voice_messages.sql`, Rückbau `rollback_community_voice_messages.sql` (vor dem B4-Rückbau ausführen). Audio-Uploads nur für Chats; die Datei wird geprüft (M4A, eine Tonspur, keine Videospur, kein QuickTime), Länge gelesen, Metadaten entfernt.
- Spalte „angehört“ (`played`): für den Absender nur im Direktchat und nur, wenn beide Lesebestätigungen an sind; das eigene Abspielen zählt nicht.
- App: Mikrofon-Knopf (`VoiceRecordControls`), Aufnahme (`useVoiceRecorder`, expo-audio), Upload (`chatVoiceUpload`), Blase (`VoiceBubble`), zentraler Player (`voicePlayer`). Kein Bearbeiten/Kopieren, Weiterleiten erlaubt. Admin-Meldungen mit Player.
- Das Halten/Wischen nutzt den PanResponder von React Native statt gesture-handler (keine neue Abhängigkeit, läuft auch in der Web-Vorschau).
- Tests: API-Unit (Upload, Abschluss, Schemas, View, Route, Push), Integration gegen Postgres 16 (`communityVoiceMessages.integration.test.ts`: Senden, Ablehnungen, Angehört-Regeln, Gruppen, Weiterleiten, Zurückrufen, Melden, Client-Sperre, Rückbau), App-Tests (Normalizer, Wellenform, Gesten, Player-Reihenfolge, Upload).

### Reihenfolge beim Ausrollen
1. Migration einspielen. 2. Backend deployen. 3. OTA-Update.
Alte Builds sehen „🎤 Sprachnachricht (0:12)“ als Text.

### Für den nächsten nativen Build
- iOS-Mikrofontext um „Sprachnachrichten“ ergänzen (`app.json` → `ios.infoPlist.NSMicrophoneUsageDescription` bzw. das expo-audio-Plugin).
- Datenschutzerklärung: Satz zu Sprachnachrichten ergänzen (privater Speicher, Links 15 Minuten, Admins hören nur gemeldete Aufnahmen, Löschung mit Konto/Zurückrufen).

### Manuell testen (zwei Testkonten, befreundet)
1. Mikrofon kurz antippen → Hinweis „Zum Aufnehmen gedrückt halten“, nichts wird gesendet.
2. Beim ersten Halten fragt iOS/Android nach dem Mikrofon; danach halten → rote Anzeige und Zeit laufen; loslassen → Blase erscheint sofort, dann gesendet.
3. Halten und nach links wischen → Aufnahme verworfen. Halten und nach oben wischen → eingerastet; Papierkorb verwirft, Senden schickt.
4. Stumm-Schalter an: Sprachnachricht spielt trotzdem. Zwei Nachrichten hintereinander von derselben Person: die zweite startet automatisch.
5. Geschwindigkeit 1× → 1,5× → 2×; auf die Wellenform tippen springt.
6. Empfänger hört ab → beim Absender wird das Mikrofon gold (Direktchat). Lesebestätigungen bei einer Seite aus → bleibt grau. In Gruppen bleibt es grau.
7. Antworten zeigt „🎤 Sprachnachricht“, Weiterleiten klappt, Bearbeiten/Kopieren fehlen im Halten-Menü.
8. Zurückrufen → Blase „Nachricht gelöscht“. Gemeldete Sprachnachricht: im Admin-Dashboard unter Meldungen anhörbar.
9. Nachrichtenanfrage (nicht befreundet): kein Mikrofon-Knopf, bis die Anfrage angenommen ist.
10. Aufnahme bis 9:50 → Vibration, Zeit rot; bei 10:00 wird gesendet.
