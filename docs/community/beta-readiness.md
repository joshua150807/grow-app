# Community V1 – Pflicht vor der Beta

Stand: 01.12.2026 · Gilt, bevor die Community für Beta-Tester eingeschaltet wird (Beta-Build mit `EXPO_PUBLIC_COMMUNITY_ENABLED=true`, Produktions-API mit `COMMUNITY_ENABLED=true`).

Hintergrund: Sobald Nutzer miteinander chatten können, prüft Apple nach **App Store Review Guideline 1.2 (User-Generated Content)**. Verlangt werden: Nutzungsbedingungen mit Null-Toleranz, Melden, Blockieren, Moderation innerhalb von 24 Stunden und ein erreichbarer Kontakt. Melden, Blockieren, Moderations-Queue, Admin-Push und die Zustimmung zu den Regeln sind bereits gebaut. Offen sind die folgenden Punkte.

| # | Punkt | Wer | Status |
|---|---|---|---|
| 1 | Datenschutzerklärung um Community ergänzen | Claude (Entwurf) + Gründer (rechtliche Freigabe) | Entwurf eingebaut (06.12.2026) – rechtliche Freigabe offen |
| 2 | Community-Regeln dauerhaft abrufbar machen | Claude | erledigt (06.12.2026): Einstellungen → Rechtliches und Link auf der Community-Startseite |
| 3 | Support-Kontakt in der App | Gründer (Adresse) + Claude (Einbau) | eingebaut (06.12.2026): `joingrowapp@gmail.com` – in App Store Connect noch eintragen (Gründer) |
| 4 | Android-Push (Firebase/FCM) | Gründer | offen |
| 5 | Ergebnisse aus dem Gründer-Test (3–4 Tage) einarbeiten | alle | läuft |

---

## 1. Datenschutzerklärung ergänzen

**Warum:** Die App verarbeitet mit der Community neue personenbezogene Daten und gibt Push-Tokens an Dienstleister weiter. Das muss in der Datenschutzerklärung stehen, sonst ist sie unvollständig (DSGVO Art. 13) und Apple kann das Review ablehnen.

**Wo:** `apps/mobile/features/legal/screens/PrivacyScreen.jsx` (Route `/tools/privacy`). Betroffen sind die Abschnitte 3 (Erhebung), 4 (Zweck), 6 (Speicherung/Löschung) und 7 (Weitergabe). Falls es eine Web-Version der Datenschutzerklärung gibt (App-Store-Link), dort gleich mitziehen.

**Neue Daten (Fakten aus dem Code, zur Übernahme):**
- Freundschaften und Freundschaftsanfragen (wer mit wem, Zeitpunkt)
- Blockierungen (nur für die blockierende Person sichtbar)
- Chats: Mitgliedschaften, Nachrichten (Text bis 2000 Zeichen, geteilte Feed-Videos), Lesestatus, Stummschaltung, Gruppenname
- Meldungen inklusive einer Kopie des gemeldeten Inhalts zum Zeitpunkt der Meldung, Bearbeitungsstatus, Sperren
- Zustimmung zu den Community-Regeln (Version, Zeitpunkt)
- Push-Tokens je Gerät (Token, Plattform, App-Version, zuletzt gesehen)
- Sichtbar für andere: Benutzername, Profilbild und Bio sind über die Suche für eingeloggte Nutzer auffindbar

**Weitergabe / Empfänger (für Abschnitt 7):**
- Expo Push Service (650 Industries, Inc., USA) zum Zustellen von Push-Benachrichtigungen; weiter an Apple Push Notification service (APNs) bzw. Google Firebase Cloud Messaging (FCM). Übermittelt werden Push-Token, Titel und Text der Benachrichtigung (z. B. Absendername und Nachrichtenvorschau bis 100 Zeichen).
- Supabase und Railway wie bisher (Datenbank bzw. Backend) – prüfen, ob sie in Abschnitt 7 schon genannt sind.

**Speicherung/Löschung (für Abschnitt 6):**
- Nachrichten, Chats und Freundschaften werden bis zur Löschung des Accounts gespeichert. Beim Löschen des Accounts werden sie automatisch mitgelöscht.
- Gelöschte Nachrichten verlieren ihren Inhalt sofort; es bleibt nur ein Platzhalter „Nachricht gelöscht“.
- Meldungen werden zur Moderation aufbewahrt. Die Aufbewahrungsdauer festlegen (Vorschlag: 12 Monate nach Abschluss).
- Push-Tokens werden beim Logout und bei abgemeldeten Geräten gelöscht.

**Rechtsgrundlage:** Vorschlag Art. 6 Abs. 1 lit. b DSGVO (Bereitstellung der Community-Funktion) und lit. f (Moderation/Missbrauchsschutz).

**Textentwurf** (Entwurf, kein Rechtsrat – bitte prüfen lassen):

> **Community (Freunde und Chats).** Wenn du die Community nutzt, verarbeiten wir deinen Benutzernamen, dein Profilbild und deine Bio (für andere eingeloggte Nutzer über die Suche auffindbar), deine Freundschaften und Freundschaftsanfragen, von dir blockierte Personen, deine Chats und Gruppen mit den darin gesendeten Nachrichten und geteilten Videos sowie deinen Lesestatus. Wenn du Inhalte oder Personen meldest, speichern wir die Meldung zusammen mit einer Kopie des gemeldeten Inhalts, um sie prüfen zu können. Außerdem speichern wir, wann du den Community-Regeln zugestimmt hast.
>
> **Push-Benachrichtigungen.** Wenn du Benachrichtigungen erlaubst, speichern wir einen gerätebezogenen Push-Token. Für die Zustellung nutzen wir den Expo Push Service (650 Industries, Inc., USA), der die Benachrichtigung an Apple (APNs) bzw. Google (FCM) weitergibt. Dabei werden der Token sowie Titel und Text der Benachrichtigung übermittelt. Du kannst Benachrichtigungen jederzeit in den Einstellungen deines Geräts deaktivieren; beim Logout löschen wir den Token.
>
> **Speicherdauer.** Community-Daten speichern wir, bis du deinen Account löschst. Gelöschte Nachrichten werden sofort unkenntlich gemacht. Meldungen bewahren wir zur Moderation bis zu 12 Monate nach ihrer Bearbeitung auf.

**Fertig, wenn:** Text freigegeben, in `PrivacyScreen.jsx` (und ggf. Web-Version) eingebaut, Datum unter „Änderungen dieser Datenschutzerklärung“ aktualisiert.

---

## 2. Community-Regeln dauerhaft abrufbar

**Warum:** Apple will, dass die Nutzungsbedingungen für UGC jederzeit einsehbar sind. Bisher sieht man die Regeln nur einmal beim ersten Öffnen der Community (`apps/mobile/features/community/components/CommunityTermsGate.jsx`).

**Umsetzung (Vorschlag):**
- Die Regeltexte aus `CommunityTermsGate.jsx` in eine gemeinsame Datei auslagern (z. B. `features/community/data/communityGuidelines.js`), damit Zustimmung und Anzeige denselben Text nutzen.
- Neuer Screen „Community-Regeln“ (nur lesen) und ein Eintrag in den Einstellungen (`features/profile/screens/ProfileSettingsScreen.jsx`) unter Rechtliches, neben Datenschutz/Impressum – nur mit Community-Flag.
- Optional: Link „Regeln“ unten auf der Community-Startseite.
- Bei einer inhaltlichen Änderung der Regeln `COMMUNITY_TERMS_VERSION` im Backend (`apps/api/src/modules/community/socialSchemas.ts`) und in der App (`features/community/services/communityApi.js`) gemeinsam erhöhen – dann müssen alle neu zustimmen.

**Fertig, wenn:** Regeln jederzeit aus den Einstellungen erreichbar, Texte identisch mit dem Zustimmungs-Screen.

---

## 3. Support-Kontakt

**Warum:** Bei Chat-Funktionen erwartet Apple einen erreichbaren Kontakt für Beschwerden und Missbrauch; die Moderations-Zusage („innerhalb von 24 Stunden“) braucht einen Kanal außerhalb der App.

**Entscheidung der Gründer nötig:** Eine Support-Adresse festlegen, idealerweise eine eigene (z. B. support@ eurer Domain) statt einer privaten Adresse. Aktuell steht in der Datenschutzerklärung (Abschnitte 1 und 12) eine private E-Mail-Adresse.

**Umsetzung:**
- Eintrag „Support kontaktieren“ in den Einstellungen (öffnet die Mail-App mit `mailto:`) – nur mit Community-Flag oder generell.
- Hinweis im Melde-Fenster (`features/community/components/ReportSheet.jsx`) nach dem Absenden: „Bei dringenden Fällen: <Adresse>“.
- Dieselbe Adresse in App Store Connect als Support-URL/E-Mail hinterlegen.

**Fertig, wenn:** Adresse festgelegt und in Einstellungen, Melde-Bestätigung und App Store Connect identisch.

---

## 4. Android-Push (Firebase/FCM)

**Warum:** Ohne FCM-Zugangsdaten bekommen Android-Nutzer keine Push-Benachrichtigungen (die App läuft trotzdem; die Token-Registrierung schlägt auf Android leise fehl).

**Schritte (Gründer, am Laptop):**
1. In der Firebase Console ein Projekt anlegen und eine Android-App mit Paketname `app.joingrow.grow` registrieren.
2. `google-services.json` herunterladen, nach `apps/mobile/google-services.json` legen und in `apps/mobile/app.json` unter `expo.android.googleServicesFile` (`"./google-services.json"`) eintragen. Die Datei enthält keine Geheimnisse im engeren Sinn, wird aber trotzdem besser nicht öffentlich geteilt.
3. In Firebase unter Projekteinstellungen → Dienstkonten einen privaten Schlüssel (FCM v1) erzeugen und per `eas credentials` → Android → Push Notifications hochladen. Den Schlüssel nicht ins Repo legen.
4. Neuen Android-Build erstellen.

**Fertig, wenn:** Ein Android-Testgerät erhält eine Chat-Benachrichtigung.

---

## 5. Gründer-Test einarbeiten

Checkliste für den Test: siehe Chat-Verlauf bzw. `docs/community/v1-scope.md`. Gefundene Probleme hier sammeln, beheben und erst dann Punkt „Freischalten“ angehen.

---

## Danach: Freischalten für die Beta

1. Branch `claude/keen-ptolemy-c0pa89` in `release/training-v2-beta` mergen (Pull Request).
2. Railway Produktion (`grow-api`, Branch `release/training-v2-beta`): `COMMUNITY_ENABLED=true` setzen, optional `EXPO_ACCESS_TOKEN`.
3. Beta-Build mit `EXPO_PUBLIC_COMMUNITY_ENABLED=true` (EAS-Umgebung bzw. Profil `beta`) als Version **1.0.10** bauen – OTA reicht hier nicht, weil 1.0.9-Geräte das Push-Modul nicht haben.
4. App Store Review vorbereiten: zwei Demo-Accounts, die schon befreundet sind und einen gemeinsamen Chat haben, plus Review-Notiz: wo Melden (lange auf Nachricht drücken, Profil, Gruppe) und Blockieren (Profil) zu finden sind und dass Meldungen innerhalb von 24 Stunden geprüft werden.
5. Notfall: `COMMUNITY_ENABLED=false` auf Railway schaltet alle Community-Routen sofort ab (App zeigt „Community ist gerade nicht verfügbar“).

---

## OTA-Updates (EAS Update) für die Community

OTA funktioniert weiterhin. Wichtig ist nur: `eas update` baut das JS-Bundle **lokal** und liest dabei **nicht** den `env`-Block des Build-Profils aus `eas.json`, sondern die lokale `.env`. Für den Community-Test-Build würden sonst Produktions-API und ausgeschaltete Community ins Update gelangen.

**Deshalb für den Community-Test-Build immer:**
```bash
cd apps/mobile
npm run update:community -- "Kurze Beschreibung"
```
Das Skript (`apps/mobile/scripts/eas-update.cjs`) nimmt Channel und alle `EXPO_PUBLIC_*`-Werte (API-Adresse, Community-, Training-V2-, Username-Login- und Empfehlungs-Flags) aus dem Profil `community-testflight` und startet `eas update`. Vorher zeigt es die verwendeten Werte an; mit `--dry-run` nur anzeigen, ohne zu veröffentlichen. Es bricht ab, wenn `EXPO_PUBLIC_SUPABASE_URL` oder `EXPO_PUBLIC_SUPABASE_ANON_KEY` weder in der Umgebung noch in `apps/mobile/.env` stehen – sonst würde ein Update ohne funktionierenden Login ausgeliefert.

**Wann OTA, wann neuer Build:**
- **OTA reicht:** reine JS-/Layout-/Text-Änderungen (Screens, Texte, Styles, Logik in der App).
- **Neuer Build nötig:** neue native Module oder Expo-Plugins, Änderungen an `app.json`-Berechtigungen/Plugins, App-Version (`runtimeVersion` ist an die App-Version gekoppelt), neue Werte in `eas.json` → `env`.
- Backend-Änderungen brauchen weder OTA noch Build (Railway deployt automatisch).

Die bestehenden Channels (`beta`, `internal-testflight`, …) laufen unverändert wie bisher (`eas update --channel beta --message "..."`); sie haben kein Community-Flag und bekommen keine Community-Updates.
