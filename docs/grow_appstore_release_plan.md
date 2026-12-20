# Grow App Store Release Plan

Stand: 30.06.2026 · aktualisiert 06.12.2026 (Community, Social-Profil und Shop vor Release)
Ziel: Erster öffentlicher App Store Release von Grow, sodass jeder Mensch die App herunterladen kann.

---

## 0. Grundentscheidung

Grow soll nicht nur als kleine Beta veröffentlicht werden, sondern als erste echte öffentliche Production-Version.

Deshalb gilt:

- Stabilität vor unnötiger Feature-Masse
- Sicherheit vor schneller Umsetzung
- Backend-Logik nicht mehr blind im Client verteilen
- KI Mentor wird fertig gebaut, aber erst mit Cashflow aktiviert (Stand 27.11.2026, kann sich ändern)
- Creator Upload kommt kontrolliert, nicht offen für alle
- Monetarisierung kommt zum Release (Entscheidung 17.12.2026): Werbe-Seeds im Feed (eigene Sponsoren vor AdMob), Amazon-Affiliate in den Empfehlungen und Grow Premium (werbefrei + KI-Mentor), jeweils mit eigenem Kill-Switch – siehe `docs/monetization/v1-plan.md`
- Community, Chats und Social-Profil (Folgen, Beiträge, Stories, Highlights) kommen vor Release (Entscheidung 06.12.2026)
- Store/Shop-Funktionen kommen vor Release (eigener Plan)
- Grow soll beim Release mit allen geplanten Kernfunktionen komplett stehen; jeder große Bereich bekommt ein eigenes Feature-Flag mit Kill-Switch

---

## 1. Release-Schnitt festlegen

### Muss vor Release

- Backend-Fundament
- Supabase/Database Security Check
- Profilsystem V1
- KI Mentor V1 fertig bauen (Aktivierung erst mit Cashflow)
- Creator-System V1
- Video-Upload V1
- KI-Empfehlung + manuelle Video-Freigabe
- Admin/CEO Dashboard für Moderation
- Feed stabilisieren
- Community V1 (Freunde, Chats, Gruppen, Videos teilen, Melden/Blockieren) – siehe `docs/community/v1-scope.md`
- Social-Profil V1 (Folgen, Beiträge, Likes, Kommentare, Stories, Highlights, Gefolgt-Feed) – siehe `docs/profile-social/v1-scope.md`
- Store/Shop V1 – eigener Plan
- Monetarisierung V1 (Werbe-Seeds, Amazon-Affiliate, Grow Premium) – siehe `docs/monetization/v1-plan.md`
- App Store Pflichtkram
- Lauf-Tool V1 (Apple Health + Health Connect Import, siehe Abschnitt 13a)
- Finales Testing

### Sollte vor Release

- Bestehende Tools vertiefen
- Kalorientracker V1, wenn realistisch
- Challenges/Rangliste

### Kann falls Zeit ist vor Release

- mehr Tools

### Bewusst erst nach Release

- automatische Freigabe von Creator-Videos (Fotos, Stories und Kommentare im Social-Profil werden automatisch per KI geprüft, siehe `docs/profile-social/v1-scope.md`)

---

## 2. Backend-Architektur

Ziel: eigenes Backend als saubere Grenze zwischen App und Datenbank.

### Aufgaben

- Backend-Technologie festlegen
- Projektstruktur definieren:
  - Routes / Controllers
  - Services
  - Repositories
  - Validation
  - Middleware
  - Error Handling
  - Logging
- Supabase-Zugriffe aus kritischen Client-Flows ins Backend ziehen
- API-Konvention festlegen
- Environment Variables sauber trennen
- API Keys niemals im Client speichern

### Kritische Bereiche zuerst ins Backend

- Auth/Profile-Zugriffe
- Creator-Anfragen
- Creator-Freischaltung
- Video-Upload
- Video-Moderation
- KI Mentor
- Admin/CEO-Funktionen
- spätere Ads/Affiliate-Schalter

---

## 3. Supabase & Database absichern

Ziel: echte Sicherheit darf nicht nur aus Client-Checks bestehen.

### Aufgaben

- RLS für jede Tabelle prüfen
- Policies für Lesen/Schreiben/Löschen prüfen
- User dürfen nur eigene Daten ändern
- Admin-Operationen serverseitig absichern
- Storage-Buckets absichern
- Fremde IDs in Updates/Deletes verhindern
- Rollenmodell prüfen
- Foreign Keys prüfen
- Unique Constraints prüfen
- Check Constraints für Rollen, Kategorien und Statuswerte prüfen
- Default-Werte und Pflichtfelder prüfen

---

## 4. Zentrale Validation

Ziel: alle Eingaben zentral und serverseitig prüfen.

### Aufgaben

- Validation-Library festlegen, z. B. Zod
- Schema für Profile
- Schema für Usernames
- Schema für Feedback
- Schema für Creator-Anträge
- Schema für Video Uploads
- Schema für KI Mentor Nachrichten
- maximale Textlängen definieren
- erlaubte Zeichen definieren
- Upload-Limits definieren
- einheitliche Fehlermeldungen definieren
- Schutz gegen Spam und überlange Payloads

---

## 5. Datenmodell sauber machen

### Kernmodelle

- users / auth users
- profiles
- user_settings
- creators
- creator_applications
- videos
- video_moderation
- video_ai_reviews
- mentor_chats
- mentor_messages
- tools
- tool_progress
- challenges
- challenge_participants
- admin_actions
- analytics_events

### Wichtige Statuswerte

Videos:

- pending
- approved
- rejected
- needs_review

Creator:

- none
- requested
- approved
- rejected
- suspended

---

## 6. Profilsystem V1

Ziel: jeder User hat ein echtes Profil und eigene Einstellungen.

### Funktionen

- Profilname
- Username
- Profilbild
- Bio optional
- Ziele/Interessen optional
- Einstellungen
- Datenschutzoptionen
- Account löschen
- Logout

### Sicherheit

- Username eindeutig
- Username-Zeichen begrenzen
- maximale Längen
- Profilbild Upload begrenzen
- User darf nur eigenes Profil ändern

---

## 7. KI Mentor V1

> Stand 27.11.2026 (Entscheidung Gründerteam, kann sich noch ändern): Der KI Mentor wird fertig gebaut, aber erst aktiviert, wenn Grow Cashflow hat. Er ist damit kein Muss für den ersten öffentlichen Release mehr. Details: docs/mentor-v1-plan.md

Ziel: KI Mentor ist fertig gebaut und kann jederzeit aktiviert werden.

### Funktionen

- Chat mit KI Mentor
- Backend-seitige KI-Anbindung
- optional gespeicherte Chat-History
- grober User-Kontext möglich
- klare Safety-Grenzen
- Rate Limits
- Fehlerbehandlung
- Loading States

### Regeln

- Kein API Key im Client
- Kein unkontrollierter direkter KI-Zugriff aus der App
- keine medizinischen/rechtlichen/finanziellen Versprechen
- Missbrauch und Spam begrenzen

---

## 8. Creator-System V1

Ziel: Upload nicht für alle öffnen, sondern kontrolliert über Creator-Zugang.

### Funktionen

- User kann Creator-Zugang beantragen
- Antrag enthält kurze Infos/Motivation
- Admin sieht Creator-Anträge
- Admin kann freischalten oder ablehnen
- nur freigeschaltete Creator dürfen Videos hochladen
- Creator kann ggf. gesperrt werden

---

## 9. Video-Upload V1

Ziel: Creator können Videos hochladen, aber nichts geht ungeprüft live.

### Funktionen

- Upload nur für freigeschaltete Creator
- Video landet immer auf pending
- technische Prüfung:
  - Dateityp
  - Größe
  - Länge
  - Format
- Upload-Fortschritt anzeigen
- Fehler sauber anzeigen
- Storage-Regeln absichern

---

## 10. Video-Prüfung V1

Ziel: KI gibt Empfehlung, Mensch entscheidet final.

### Ablauf

1. Creator lädt Video hoch
2. Video bekommt Status pending
3. KI prüft Video/Inhalt soweit möglich
4. KI gibt Empfehlung:
   - passend
   - kritisch
   - ablehnen
   - manuelle Prüfung nötig
5. Admin sieht Empfehlung
6. Admin entscheidet final:
   - approve
   - reject
   - needs_review

### Wichtig

- keine automatische Freigabe zum Start
- Moderationsentscheidung protokollieren
- Ablehnungsgrund optional speichern

---

## 11. Admin/CEO Dashboard umbauen

Ziel: Dashboard wird echtes Kontrollzentrum.

### Funktionen

- Creator-Anträge anzeigen
- Creator freischalten/ablehnen/sperren
- hochgeladene Videos prüfen
- KI-Empfehlung sehen
- Video freigeben/ablehnen
- User/Rollen verwalten
- wichtige Analytics sehen
- Admin-Aktionen protokollieren

---

## 12. Feed stabilisieren

Ziel: öffentlicher Release braucht einen sauberen Feed.

### Aufgaben

- Performance prüfen
- Video-Ladeverhalten prüfen
- Audio-Verhalten prüfen
- schnelles Scrollen prüfen
- Fehlerfälle behandeln
- leere States
- langsame Verbindung
- App-Wechsel / Pause / Resume
- keine kaputten Videos anzeigen

---

## 13. Bestehende Tools vertiefen

Ziel: lieber wenige Tools richtig gut als viele halbgar.

### Priorität

1. Training
2. Habits / Todo
3. Affirmationen
4. Feedback
5. Journal

### Aufgaben

- UI finalisieren
- Logik stabilisieren
- Daten speichern
- leere States
- Fehlerfälle
- kleine Verbesserungen für echten Nutzen

---

## 13a. Lauf-Tool V1

Status: Muss vor Release (iOS und Android).

### Grundentscheidung

- Grow baut **kein eigenes GPS-Tracking**. Gelaufen wird mit der App, die der Nutzer ohnehin nutzt (Strava, Apple Watch, Garmin, Nike Run Club, ...).
- Grow liest die fertigen Läufe aus **Apple Health (iOS)** und **Health Connect (Android)**. Dorthin schreiben die gängigen Tracker ihre Läufe, ohne dass wir pro Anbieter eine Partner-API brauchen.
- **Keine direkte Strava-API in V1** (Partner-Review, Athleten-Limit, strenge Nutzungsbedingungen für Daten und KI). Kann nach Release ergänzt werden.
- Nur **lesen**, nichts in Health schreiben.

### Ablauf für Nutzer

1. Laufen bleibt eine Einheit im Trainingsplan-Tool.
2. Startet der Nutzer eine Lauf-Einheit im Trainingsplan, landet er im **Lauf-Tool** (mit Bezug auf Plan und Tag).
3. Im Lauf-Tool startet er den Lauf erneut. Der Button öffnet die gewählte Tracker-App (z. B. Strava).
4. Nach dem Lauf importiert Grow den Lauf aus Apple Health / Health Connect, zeigt ihn im Lauf-Tool und hakt die geplante Einheit ab.
5. Fallback: Lauf manuell eintragen (wie heute schon im Training-Tool möglich).

### Tickets

1. ✅ **Backend + DB:** Tabelle `run_activities` (Owner-gebunden, RLS nur Lesen, Schreiben nur über Backend), `POST /v1/runs/import` (Batch, idempotent über Quelle + externe ID), `GET /v1/runs`. Zod-Validation und Tests.
2. ✅ (Code) **Native Health-Anbindung:** Expo Config Plugins für HealthKit und Health Connect, Berechtigungstexte, neuer Dev-Build. Kein EAS-Update möglich, neuer Store-Build nötig.
3. ✅ (Code) **Lauf-Tool Screen:** Läufe holen, ans Backend senden, Liste und Detail, Leer- und Fehlerzustände, Berechtigung abgelehnt.
4. ✅ (Code) **Trainingsplan-Verknüpfung:** Lauf-Einheit starten → Lauf-Tool. Importierten Lauf der geplanten Einheit zuordnen (Ownership-Prüfung im Backend). Button für Tracker-App per Deep Link.
4b. ✅ (Code) **Trainingsplan-Verknüpfung für Training V2:** In „Mein Training“ ist eine Lauf-Einheit auswählbar, „Lauf starten“ öffnet das Lauf-Tool mit Plan und Einheit. „Eintragen“ (`POST /v1/runs/:id/assign` mit `plan_id` + `unit_id`) speichert über den normalen V2-Speicherweg eine abgeschlossene Laufeinheit in `training_sessions_v2` (Start/Ende aus dem Lauf, Zyklus springt weiter, Idempotenz über die Lauf-ID). Ohne Lauf-Daten: „Ohne Lauf-Daten abhaken“. Neue Spalte `run_activities.training_session_v2_id` (Migration `20261218120000`, Rückbau in `docs/running/rollback_run_activities.sql`). Offen: Der Server schlägt als „Nächstes Training“ weiterhin nur Krafteinheiten vor (Lauf-Einheit von Hand antippen); Grow Points gibt es für Läufe noch nicht (Plausibilitätsprüfung verlangt Sätze); Distanz/Pace stehen nur im Lauf-Tool, nicht im V2-Verlauf.
5. 🟡 **Store-Pflicht:** Texte und Datenschutz-Abschnitt in der App fertig (`docs/store-health-declarations.md`), Einreichen offen. Datenschutzerklärung (Gesundheitsdaten), App Privacy Labels (Health & Fitness), Health-Connect-Deklaration in der Play Console, Review-Notizen.

Status-Hinweis: „(Code)“ heißt umgesetzt und getestet ohne Gerät. Abnahme auf echtem iPhone/Android steht aus (`docs/running-health-integration.md`).

Test-Stand (09.12.2026): Das Lauf-Tool liegt auf `claude/social-profile-dev` und wird mit dem nativen Test-Build (`community-testflight`, API `community-test`) von Admin/CEO getestet. Merge nach `main` erst nach dieser Abnahme.

### Wichtig

- Gesundheitsdaten nie für Werbung oder Tracking nutzen, nicht an Dritte weitergeben.
- Nur die minimal nötigen Felder speichern (Start, Ende, Dauer, Distanz, Quelle). Keine GPS-Route in V1.
- Laufdaten für den KI Mentor erst nach Mentor V1 und nur als Zusammenfassung.
- Play-Console-Freigabe für Health Connect früh beantragen, die Prüfung dauert.

---

## 14. Neues Tool: Kalorientracker V1

Status: Wunschfeature, nur wenn zeitlich realistisch.

### V1-Idee

- Kalorienziel festlegen
- Mahlzeiten eintragen
- Tagesübersicht
- Protein optional
- einfache Historie

### Wichtig

- Nicht zu groß bauen
- Keine medizinischen Versprechen
- lieber simple V1 als komplexer Tracker

---

## 15. Monetarisierung V1 (Werbung, Affiliate, Premium)

Ziel: zum Release live, aber jederzeit per Server-Schalter abschaltbar. Details, Kosten und offene Punkte: `docs/monetization/v1-plan.md`.

### Umfang

- Werbe-Seeds im Feed (Standard: nach 5 Seeds, dann alle 7): eigene Sponsor-Kampagnen haben Vorrang, Google AdMob füllt auf
- AdMob nur jugendfrei (PG) + gesperrte Kategorien in der AdMob-Konsole; ohne Einwilligung nur nicht-personalisierte Werbung
- Amazon-Affiliate-Links in den Empfehlungen, klar als „Anzeige · Affiliate-Link“ gekennzeichnet
- Grow Premium per RevenueCat (App Store + Google Play): keine Werbung, KI-Mentor (sobald auf main)
- Sponsor-Kampagnen im Admin-Dashboard; jede Kampagne startet als Entwurf und geht erst nach menschlicher Prüfung live

### Kill-Switches (Backend-Env)

- `ADS_ENABLED`, `ADMOB_ENABLED`, `SPONSOR_ADS_ENABLED`, `AFFILIATE_ENABLED`, `PREMIUM_ENABLED`
- Gesundheits- und Trainingsdaten werden nie für Werbung genutzt

---

## 16. Community V1 & Social-Profil V1

Status: Muss vor Release (Entscheidung 06.12.2026).

### Community V1 (gebaut, Abschluss T7–T9 offen)

- Freunde, Suche, Blockieren
- private Chats und Gruppen-Chats
- Videos in Chats senden
- Melden und Admin-Moderation
- Push-Benachrichtigungen
- Details: `docs/community/v1-scope.md`

### Social-Profil V1

- Folgen, Follower-Listen, öffentliche/private Profile
- Profil-Tab im Instagram-Aufbau, Statistiken als Button
- Beiträge (Fotos/Videos), Likes, Kommentare, Beiträge in Chats senden
- Stories, Story-Editor, Highlights
- Gefolgt-Feed im Community-Tab
- automatische KI-Prüfung von Bildern und Kommentaren, Admin-Queue
- Details: `docs/profile-social/v1-scope.md`

### Ebenfalls vor Release

- Challenges
- Rangliste
- Punkte/Status sichtbar

---

## 17. Testing-Struktur

Ziel: nicht nur manuell testen, sondern wichtige Bereiche absichern.

### Aufgaben

- Unit Tests für wichtige Funktionen
- Backend Tests
- API Tests
- Validation Tests
- Auth/Profile Tests
- Creator Upload Tests
- KI Mentor Tests
- Video-Freigabe Tests
- kritische App-Flows manuell auf echten Geräten testen

---

## 18. Security & Performance Check

### Security

- RLS final prüfen
- Policies final prüfen
- Storage final prüfen
- Rate Limits
- Upload-Missbrauch verhindern
- Admin-Zugriffe serverseitig erzwingen
- keine Secrets im Client

### Performance

- Pagination
- kein unnötiges select('*')
- Indexes prüfen:
  - user_id
  - video_id
  - created_at
  - is_active
  - role
  - tool_id
- Admin/Analytics langfristig über Views, RPCs oder Backend aggregieren

---

## 19. Rechtliches & App Store Pflicht

### Muss

- Datenschutz
- Nutzungsbedingungen
- Impressum
- Support-Kontakt
- Account löschen
- Melden/Blockieren, sobald UGC/Community relevant ist
- Moderationsprozess erklären
- Altersfreigabe prüfen
- KI-Hinweise prüfen
- Abo-Bedingungen (automatische Verlängerung, Kündigung, Testphase) und Werbekennzeichnung, siehe `docs/monetization/v1-plan.md`

---

## 20. Finaler Beta/TestFlight Durchlauf

### Testbereiche

- Onboarding
- Login/Signup
- Feed
- Rating
- Feedback
- Tools
- KI Mentor
- Profil
- Creator-Antrag
- Video-Upload
- Admin-Freigabe
- Push/OTA Verhalten
- App-Wechsel
- schwache Verbindung
- echte iPhones verschiedener Größen

---

## 21. App Store Material

### Aufgaben

- App Name final
- Beschreibung
- Keywords
- Kategorie
- Screenshots
- App Preview optional
- Altersfreigabe
- Review Notes
- Datenschutzangaben im App Store Connect
- Support URL
- Marketing URL optional

---

## 22. Release Candidate

Ziel: ab hier keine riskanten Feature-Änderungen mehr.

### Aufgaben

- finaler Production Build
- Version/Build Number setzen
- EAS Build
- finale Smoke Tests
- nur noch Bugfixes
- keine großen UI-/Architekturänderungen mehr

---

## 23. App Store Einreichung

### Ablauf

- Build auswählen
- Metadaten prüfen
- Datenschutzangaben prüfen
- Review Notes prüfen
- Einreichen
- Rückfragen von Apple beantworten
- nach Approval kontrolliert veröffentlichen

---

## 24. Nach Release

### Geplante Erweiterungen

- Ab ca. 2.500 $ Abo-Umsatz/Monat: Wechsel von RevenueCat auf native Abrechnung prüfen
- automatische Freigabe von Creator-Videos
- mehr Tools
- KI Mentor tiefer personalisieren
- Creator-System ausbauen
- Analytics verbessern

---

## Aktueller Arbeitsmodus für neue Chats

Wenn diese Datei in einen neuen Chat geschickt wird, gilt:

1. Nicht den kompletten Plan neu erfinden.
2. Erst fragen oder prüfen, an welchem Punkt wir gerade stehen.
3. Den nächsten sinnvollen Schritt aus dem Plan ableiten.
4. Features in Muss / Sollte / Nach Release einordnen.
5. Risiken klar benennen.
6. Keine riesigen Nachrichten schreiben.
7. Den User beim strukturierten Abarbeiten unterstützen.

---

## Merksatz

Grow 1.0 soll komplett stehen – und dabei öffentlich stabil und sicher sein.
KI Mentor ist Pflicht – als Teil von Grow Premium.
Creator Upload kommt kontrolliert.
Community, Social-Profil und Shop kommen vor Release, jeder Bereich mit eigenem Kill-Switch.
Werbung, Affiliate und Premium kommen zum Release – jeweils mit Kill-Switch.
