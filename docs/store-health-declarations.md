# Store-Angaben für das Lauf-Tool (Apple Health / Health Connect)

Stand: 04.12.2026. Gehört zu Abschnitt 13a (Ticket 5) in `grow_appstore_release_plan.md`.
Technischer Stand und Testanleitung: `running-health-integration.md`.

> Diese Texte sind ein Entwurf. Datenschutzerklärung und Store-Angaben müssen zueinander
> und zur App passen. Bitte vor dem Einreichen einmal rechtlich prüfen lassen
> (Gesundheitsdaten sind besondere Kategorien nach Art. 9 DSGVO).

## Was die App tatsächlich tut (Grundlage für alle Angaben)

| Punkt | Stand |
|---|---|
| Gelesene Daten | Laufeinheiten: Start, Ende, aktive Dauer, Distanz, Quell-App |
| Android-Berechtigungen | `android.permission.health.READ_EXERCISE`, `android.permission.health.READ_DISTANCE` |
| iOS-Typen (nur lesen) | `HKWorkoutType`, `HKQuantityTypeIdentifierDistanceWalkingRunning` |
| Schreiben in Health | nein |
| Hintergrundzugriff | nein (kein Background Delivery, kein `READ_HEALTH_DATA_IN_BACKGROUND`) |
| Historie | nur letzte 30 Tage (kein `READ_HEALTH_DATA_HISTORY`) |
| Speicherung | Backend-Datenbank (Tabelle `run_activities`), an den Account gebunden, Löschung mit Account |
| Weitergabe | keine; keine Werbung, kein Tracking, kein KI-Training |
| Datenschutz-Link im Health-Connect-Dialog | öffnet die Datenschutzerklärung in der App (`/tools/privacy`) |

---

## Google Play Console

### 1. Health Connect-Berechtigungen (App-Inhalte → Health apps / Health Connect)

**Kernfunktion der App (Kurzbeschreibung):**
> Grow ist eine Selbstverbesserungs-App mit Tools wie Trainingsplan, Gewohnheiten und Zielen. Das Lauf-Tool zeigt dem Nutzer seine Läufe, die er mit einer anderen App (z. B. Strava, Garmin, Samsung Health) aufgezeichnet hat, und trägt sie in seinen Trainingsplan ein.

**READ_EXERCISE – Begründung:**
> Grow liest Trainingseinheiten vom Typ Laufen und Laufband, um sie dem Nutzer im Lauf-Tool anzuzeigen (Datum, Dauer) und einer geplanten Lauf-Einheit in seinem Trainingsplan zuzuordnen. Andere Sportarten werden ignoriert. Die Daten werden nur nach ausdrücklicher Freigabe gelesen, nur im Vordergrund, und nur für die letzten 30 Tage.

**READ_DISTANCE – Begründung:**
> Grow liest die Distanz innerhalb einer Laufeinheit, um dem Nutzer Kilometer, Pace und seine Wochenübersicht im Lauf-Tool anzuzeigen. Distanzen außerhalb von Laufeinheiten werden nicht verwendet.

**Weitere Fragen (typisch):**
- Werden Daten an Dritte weitergegeben? → **Nein** (Hosting-Dienstleister verarbeitet im Auftrag).
- Werden Daten für Werbung genutzt? → **Nein**
- Werden Daten verkauft? → **Nein**
- Werden Daten für Bonitätsprüfung/Versicherung genutzt? → **Nein**
- Kann der Nutzer die Löschung verlangen? → **Ja** (Account löschen in der App oder per E-Mail)

Google verlangt oft ein **Video**, das den Ablauf zeigt. Vorschlag (30–60 s, Android-Gerät):
1. Tools → Laufen → Erklärungstext → „Verbinden“
2. Health-Connect-Dialog mit „Training“ und „Distanz“ → im Dialog auf den Datenschutz-Link tippen → Grow zeigt die Datenschutzerklärung (Abschnitt 3a) → zurück → erlauben
3. Läufe erscheinen in der Liste
4. Trainingsplan → Training starten → Lauf-Einheit → Lauf eintragen

### 2. Datensicherheit (App-Inhalte → Datensicherheit)

Zusätzlich zu den bestehenden Angaben:

| Datentyp | Erhoben | Geteilt | Optional | Zweck |
|---|---|---|---|---|
| Gesundheit und Fitness → **Fitnessinformationen** | Ja | Nein | Ja (Nutzer entscheidet) | App-Funktionalität |

- Daten werden bei der Übertragung verschlüsselt: **Ja** (HTTPS)
- Nutzer kann die Löschung der Daten beantragen: **Ja**

### 3. Datenschutzerklärung
Öffentliche URL für beide Stores: **https://joingrow.app/datenschutz.html**
(Repo `Grow-website`, Branch `claude/privacy-policy-page`, nach dem Merge live). Der Text ist aus der App erzeugt (`features/legal/screens/PrivacyScreen.jsx`, inkl. Abschnitt 3a). Bei Änderungen an einer Stelle bitte die andere mitziehen.

---

## Apple App Store Connect

### 1. App-Datenschutz (App Privacy)

Zusätzlich zu den bestehenden Angaben:
- **Gesundheit & Fitness → Fitness**
  - Verwendung: **App-Funktionalität**
  - Mit der Identität des Nutzers verknüpft: **Ja** (an den Account gebunden)
  - Für Tracking verwendet: **Nein**

(„Gesundheit“ im engeren Sinn, also medizinische Daten, wird nicht erhoben.)

### 2. Capability
HealthKit muss am App Identifier `app.joingrow.grow` aktiv sein. Das Expo-Plugin setzt das Entitlement, EAS gleicht es beim Build ab. Kein „Clinical Health Records“, kein Background Delivery.

### 3. Notiz für das App Review (Englisch, zum Reinkopieren)

> **HealthKit usage**
> Grow reads running workouts (start/end time, duration, distance, source app) from Apple Health. It does not write any data to Apple Health and does not read any other health data.
>
> Where to find it: Tools tab → "Laufen" (Running) → "Verbinden" (Connect). After granting access, the user's runs from the last 30 days are shown in the list. In the training plan (Tools → "Trainingsplan" → "Training starten"), tapping a running day opens the running tool, where an imported run can be assigned to the planned session ("Eintragen").
>
> The data is used only to show the user their own runs and training progress inside the app. It is not used for advertising or tracking, not shared with third parties, not sold and not stored in iCloud.
>
> Demo account: [E-Mail / Passwort eintragen]. Note: the reviewer device needs at least one running workout in Apple Health (e.g. recorded with the Workout app or added manually in the Health app) to see imported runs.

---

## Checkliste vor dem Einreichen

- [ ] Migrationen `20261203120000_add_run_activities.sql` und `20261204120000_link_run_activities_to_training_sessions.sql` in Produktion ausgeführt
- [ ] Backend mit `/v1/runs` deployt, bevor der neue App-Build live geht
- [x] Öffentliche Datenschutzerklärung als Seite angelegt (`Grow-website`, Branch `claude/privacy-policy-page`)
- [ ] Website-Branch gemergt, https://joingrow.app/datenschutz.html erreichbar und in beiden Stores als Datenschutz-URL eingetragen
- [ ] Play Console: Health-Connect-Deklaration abgeschickt (+ Video)
- [ ] Play Console: Datensicherheit aktualisiert
- [ ] App Store Connect: App Privacy aktualisiert, Review-Notiz mit Demo-Account
- [ ] Android-Dev-Build: Datenschutz-Link im Health-Connect-Dialog öffnet die Datenschutzerklärung
- [ ] iOS- und Android-Testlauf nach `running-health-integration.md`
