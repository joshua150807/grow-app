# Lauf-Tool V1: Apple Health und Health Connect

Stand: 03.12.2026. Gehört zu Abschnitt 13a in `grow_appstore_release_plan.md`.

## Was eingebaut ist (Ticket 2)

| Teil | Datei |
|---|---|
| iOS: Läufe aus Apple Health lesen | `apps/mobile/features/tools/running/services/healthRuns.ios.js` |
| Android: Läufe aus Health Connect lesen | `apps/mobile/features/tools/running/services/healthRuns.android.js` |
| Andere Plattformen (Web): „nicht verfügbar“ | `apps/mobile/features/tools/running/services/healthRuns.js` |
| Umwandlung ins Backend-Format, Prüfung | `apps/mobile/features/tools/running/services/runImportMapper.js` |
| Backend-Aufrufe `/v1/runs` | `apps/mobile/features/tools/running/services/runsApi.js` |
| Lesen + Hochladen in einem Schritt | `apps/mobile/features/tools/running/services/runSync.js` |

Bibliotheken (exakt gepinnt):
- `@kingstinct/react-native-healthkit` 16.2.0 (+ `react-native-nitro-modules` 0.37.2)
- `react-native-health-connect` 4.1.3 (enthält das Expo-Plugin, **nicht** zusätzlich `expo-health-connect` installieren)
- `expo-build-properties` (Android `minSdkVersion` 26, Pflicht für Health Connect)

Gelesen werden nur: Start, Ende, aktive Dauer, Distanz, Quell-App. Keine GPS-Route, keine Herzfrequenz, nichts wird in Health geschrieben. Import-Fenster: letzte 30 Tage.

## Wichtig: neuer nativer Build

- Die App-Version bleibt **1.0.11** (Entscheidung 09.12.2026 auf `claude/social-profile-dev`, siehe `docs/profile-social/gesamtcheck.md`). Ältere 1.0.11-Builds ohne die Health-Module bekommen dieses JS deshalb per EAS Update mit.
- Dafür laden `healthRuns.ios.js` und `healthRuns.android.js` die Health-Bibliotheken erst beim ersten Aufruf und nur, wenn das native Modul im Build steckt (`services/healthNativeLoader.js`). Ein Import ganz oben würde in alten Builds die ganze App beim Start abstürzen lassen, weil beide Bibliotheken schon beim Laden `TurboModuleRegistry.getEnforcing` aufrufen. Im alten Build zeigt das Lauf-Tool stattdessen „Grow aktualisieren“.
- Expo Go funktioniert hierfür nicht. Zum Testen den nativen Test-Build nutzen:

```bash
eas build --profile community-testflight --platform ios
```

```bash
eas build --profile community-testflight --platform android
```

- iOS: Das HealthKit-Entitlement (`com.apple.developer.healthkit`) setzt das Plugin. EAS gleicht die Capability beim Build mit dem Apple-Developer-Konto ab. Falls nicht: im Apple Developer Portal beim App Identifier `app.joingrow.grow` HealthKit aktivieren.
- Android: `minSdkVersion` steigt auf 26 (Android 8). Geräte mit Android 7 bekommen den neuen Build nicht mehr.

### Alter Build mit neuem OTA (Rückwärtskompatibilität)
1. Gerät mit einem 1.0.11-Build von vor dem Lauf-Tool, OTA laden.
2. App startet ohne Absturz. Tools → Laufen öffnet sich, die Karte zeigt „Grow aktualisieren“, kein Verbinden-Knopf.
3. „Lauf starten“ mit Strava funktioniert trotzdem, die Liste ist leer, keine Fehlermeldung.

## Testanleitung

Seit Ticket 3 gibt es das Lauf-Tool: Tools → **Laufen** (`/tools/running`).

### Oberfläche (beide Plattformen)
1. Lauf-Tool öffnen → Karte „Diese Woche“ (0 Läufe), „Lauf starten“, „Mit Apple Health/Health Connect verbinden“, leere Liste.
2. App wählen (Strava, Garmin, Nike, Uhr/andere) → App schließen und neu öffnen → Auswahl bleibt.
3. „Mit Strava starten“ → Strava öffnet sich. Ohne Strava → App Store / Play Store öffnet sich.
4. „Uhr / andere App“ → Hinweis-Dialog statt App-Wechsel.
5. „Verbinden“ → Systemdialog → erlauben → Läufe erscheinen, Meldung „N neue Läufe.“
6. In Strava einen Lauf aufzeichnen, zurück zu Grow wechseln → Lauf erscheint automatisch (Auto-Sync beim Zurückkehren, höchstens alle 30 s).
7. Aktualisieren-Knopf (Kreispfeil) → „Alles aktuell.“
8. Flugmodus → Aktualisieren → rote Fehlermeldung, schließbar. Flugmodus aus → „Erneut versuchen“ bei der Liste funktioniert.
9. „Verbindung verwalten“ → Android: Health Connect öffnet sich. iOS: Dialog mit Hinweis und „Ausschalten“.

### Training V2 (Ticket 4b)
Vorher die Migration `20261218120000_link_run_activities_to_training_sessions_v2.sql` ausführen.

1. Training → „Mein Training“ → Lauf-Einheit antippen → Knopf heißt „Lauf starten“ → das Lauf-Tool öffnet sich mit „GEPLANTE EINHEIT · <Name>“.
2. Lauf mit Strava o. ä. aufzeichnen → zurück zu Grow → Lauf steht in der Karte → „Eintragen“.
3. Karte zeigt „<Name> erledigt“, in der Liste steht beim Lauf ein Haken mit dem Einheitsnamen.
4. Zurück zu „Mein Training“: Verlauf zeigt die Einheit als „Lauf · N Min.“. Die nächste Einheit im Zyklus ist die nach dem Lauf.
5. Denselben Lauf nochmal eintragen geht nicht (nicht mehr in der Auswahl; Server antwortet 409).
6. „Ohne Lauf-Daten abhaken“ → Rückfrage → Einheit ist abgehakt, im Verlauf „Lauf“ ohne Dauer.
7. Hinweis: „Nächstes Training“ schlägt weiterhin nur Krafteinheiten vor. Die Lauf-Einheit muss man antippen.

### Trainingsplan-Verknüpfung, alter Trainingsplan (Ticket 4)
Vorher die Migration `20261204120000_link_run_activities_to_training_sessions.sql` ausführen. Sie liest den ID-Typ von `training_sessions` selbst aus (uuid oder bigint) und ändert keine Trainings-Tabelle.

1. Trainingsplan → „Training starten“ → Lauf-Einheit antippen → das **Lauf-Tool** öffnet sich mit der Karte „GEPLANTE EINHEIT · <Name>“. Gym-Tage öffnen weiter das normale Training.
2. Ohne passenden Lauf: Hinweis „Starte deinen Lauf unten …“.
3. Lauf in Strava aufzeichnen → zurück zu Grow → der Lauf steht in der Karte → „Eintragen“.
4. Karte wechselt auf „<Name> erledigt“, in der Liste steht beim Lauf ein Haken mit dem Tagesnamen.
5. Trainingsplan → Verlauf: eine neue Laufeinheit mit Minuten, km und Pace (wie bei der Eingabe von Hand). Profil-Statistik zählt sie mit.
6. Denselben Lauf nochmal eintragen geht nicht (er ist nicht mehr in der Auswahl). Einheit im Verlauf löschen → Lauf ist wieder frei.
7. „Lauf manuell eintragen“ öffnet das bisherige Formular für diese Einheit.

### iOS (echtes iPhone oder Simulator)
1. Im Simulator: Health-App öffnen → „Alle Daten“ ist leer. Testlauf anlegen geht am einfachsten mit einem echten Gerät, auf dem Strava/Apple Watch Läufe in Health schreiben.
2. `requestHealthAccess()` → Apple-Dialog erscheint mit dem deutschen Text. „Workouts“ erlauben.
3. `syncRunsFromHealth()` → `found` = Anzahl Läufe der letzten 30 Tage, `created` beim ersten Mal gleich `found`.
4. Nochmal ausführen → `created: 0`, `unchanged` = `found` (keine Duplikate).
5. In Supabase prüfen: `select * from run_activities order by started_at desc;` zeigt die Läufe mit `source = 'apple_health'` und richtiger Quell-App.
6. Gegenprobe: In Health → Profil → Apps → Grow die Freigabe entziehen → Sync liefert `found: 0` (HealthKit meldet Ablehnung nicht als Fehler).

### Android (Gerät mit Android 9+, besser 14+)
1. Ab Android 14 ist Health Connect eingebaut, darunter die Health-Connect-App aus dem Play Store installieren.
2. Strava/Garmin/Samsung Health mit Health Connect verbinden, einen Lauf synchronisieren lassen.
3. `requestHealthAccess()` → Health-Connect-Dialog mit „Training“ und „Distanz“ → erlauben → Rückgabe `true`.
4. Im Dialog auf den Datenschutz-Link tippen → Grow öffnet sich (Rationale-Intent ist konfiguriert).
5. `syncRunsFromHealth()` → wie bei iOS, `source = 'health_connect'`.
6. Laufband-Lauf ohne Distanz → wird mit `distance_meters = null` importiert.
7. Health Connect deinstalliert/zu alt → Fehler mit `code = 'HEALTH_UNAVAILABLE'` bzw. `HEALTH_UPDATE_REQUIRED`.

## Store-Pflichten (Ticket 5, früh anfangen)

**Google Play**
- Play Console → App-Inhalte → **Health Connect-Berechtigungen**: Formular ausfüllen, Nutzung von `READ_EXERCISE` und `READ_DISTANCE` begründen. Die Prüfung kann mehrere Wochen dauern.
- Datensicherheit: Gesundheits- und Fitnessdaten angeben (erfasst, nicht geteilt, nicht für Werbung).
- Datenschutzerklärung muss Gesundheitsdaten ausdrücklich nennen.

**Apple**
- App Privacy: „Gesundheit & Fitness“ → Fitness, verknüpft mit Nutzer, nicht für Tracking.
- Review-Notiz: wo HealthKit in der App sichtbar genutzt wird (Lauf-Tool) und dass nur gelesen wird.
- Gesundheitsdaten nicht in iCloud speichern, nicht für Werbung nutzen (App Review Guideline 5.1.3).
