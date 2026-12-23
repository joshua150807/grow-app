# Deep-Work-App-Sperre und Kalenderabgleich

Beide Funktionen brauchen einen neuen nativen Build. Ein OTA-Update reicht nicht. In alten Builds
bleiben sie ausgeblendet. Keine Migration, keine neuen API-Endpunkte.

## App-Sperre (nur iOS)

- Während einer Deep-Work-Session sperrt iOS alle Apps außer den erlaubten (Screen Time / Family Controls).
- Code: `apps/mobile/features/tools/deep-work/services/deepWorkAppBlock.js`, `apps/mobile/modules/app-block`,
  `apps/mobile/plugins/withScreenTimeExtensionTargets.js`.
- iOS selbst hebt die Sperre zum geplanten Ende auf, auch wenn Grow geschlossen ist.

### Vor dem Build bei Apple prüfen

„Family Controls (Distribution)“ muss für alle vier App-IDs freigegeben und aktiviert sein:

- `app.joingrow.grow`
- `app.joingrow.grow.ActivityMonitorExtension`
- `app.joingrow.grow.ShieldAction`
- `app.joingrow.grow.ShieldConfiguration`

Alle vier brauchen außerdem die App-Gruppe `group.app.joingrow.grow`.

## Kalenderabgleich (iOS und Android)

- Schalter „Mit Kalender abgleichen“ unter dem Monatskalender im Tagesplaner.
- Gelesen werden alle Kalender des Geräts, also auch Google-Konten, die auf dem iPhone in den
  Kalender-Einstellungen eingerichtet sind. Es gibt keinen eigenen Google-Login.
- Neue Grow-Termine landen im Standardkalender des Geräts, wählbar unter „Neue Termine in“.
- Fremde Termine werden nur angezeigt. Sie werden nicht gespeichert und nicht hochgeladen, der
  KI Mentor und die Statistik kennen sie nicht.
- Abgeglichen werden Termine von 30 Tagen zurück bis 365 Tage voraus, und zwar beim App-Start, bei
  der Rückkehr in die App, beim Öffnen des Tagesplaners und nach jeder Änderung. Im Hintergrund
  passiert nichts.
- Wurde ein Termin auf beiden Seiten geändert, gewinnt der Kalender. Ausnahme: Er wurde gerade in Grow gespeichert.
- Serientermine ändert oder löscht Grow nie selbst, sie öffnen sich im Kalender-Fenster des Systems.
- Fehlen Zugriff, Anmeldung, Netz oder Kalender, wird nichts gelöscht. Fehlen viele verknüpfte
  Termine auf einmal, bleiben sie in Grow stehen.
- Code: `apps/mobile/features/tools/daily-planner/services/calendarSync*.js`, `calendarMapping.js`, `deviceCalendar.js`.

Bekannte Grenzen: Wer Grow auf zwei Geräten mit demselben Kalenderkonto nutzt, kann einen Termin
doppelt im Kalender bekommen, wenn das zweite Gerät abgleicht, bevor der Kalender dort aktualisiert ist.
Nach dem Löschen und Neuinstallieren muss der Kalender neu verbunden werden. Gleiche Termine werden wiedererkannt.

## Test auf dem Gerät

App-Sperre:

1. Sperre einschalten, Zugriff erlauben, zwei Apps auswählen, Session mit 20 Minuten starten.
2. Erlaubte Apps öffnen sich, andere zeigen den Sperrbildschirm. Grow und Telefon bleiben benutzbar.
3. Pause gibt frei, Fortsetzen sperrt wieder, Beenden gibt frei.
4. Session starten, Grow aus dem App-Umschalter wischen, Ende abwarten: Apps sind wieder frei.
5. Schritt 4 mit einer Session unter 15 Minuten wiederholen.
6. Während der Session abmelden: Apps sind frei.
7. Erlaubter Browser lädt Webseiten.

Kalender:

1. Verbinden: vorhandene Kalendertermine erscheinen im Tag und als Punkt im Monat, Grow-Termine im Kalender.
2. Termin in Grow anlegen, ändern, löschen und jeweils den Kalender prüfen.
3. Dasselbe im Kalender, danach Grow öffnen.
4. Ganztägig, mehrtägig, über Mitternacht und Serientermin prüfen.
5. Google-Kalender als Ziel wählen, neuen Termin in Grow anlegen, in Google Kalender prüfen.
6. Zugriff in den iOS-Einstellungen entziehen, Grow öffnen: kein Grow-Termin verschwindet.
7. Trennen und neu verbinden: keine doppelten Termine.

## App Store

- Review-Notizen: Family Controls dient nur der selbst gewählten Fokus-Sperre, die App-Auswahl bleibt auf dem Gerät.
- Termine, die der Nutzer aus Grow in den Kalender spiegelt und dort ändert, landen wie bisher als Grow-Termin auf
  dem Server. Datenschutzerklärung um Kalenderzugriff und Bildschirmzeit ergänzen.
