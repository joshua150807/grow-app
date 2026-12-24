# Merge-Tag: Mentor + Monetarisierung + Konto löschen live bringen

Stand: 23.12.2026. Branch: `claude/ki-mentor-grow-planning-1v4cp9`. Jeder Schritt nur mit Freigabe.
Ziel: Nach dem Merge läuft alles, Schalter werden einzeln eingeschaltet.

## A. Vorher (Tage bis Wochen davor)

- [ ] Konten nach `docs/release/accounts-setup.md` eingerichtet, alle Werte vorhanden
- [ ] Rechtstexte geprüft und veröffentlicht (`docs/legal/README.md`): Datenschutz Website = App, AGB online,
      Seite „Konto löschen“ online, `app-ads.txt` online
- [x] Entscheidung E5: Grow ab 13 mit Teen-Konten, Mentor ab 16, Geburtsdatum bei der Registrierung gebaut
      (`docs/release/age-declaration.md`)
- [ ] Rechtliche Prüfung Teen-Konten (Gesundheitsdaten und Käufe unter 16, siehe `docs/release/age-declaration.md`)
- [ ] Ernährungstool angedockt oder bewusst später (Migration `20270106120000_add_nutrition_tool.sql` braucht eine
      neue Nummer, sie kollidiert mit der Monetarisierung)
- [ ] Ziel-Branch aktuell in den Mentor-Branch gemergt, Konflikte gelöst, alle Tests grün:
      `npm test` (API, App), Integrationstests, `npm run build:api`, `npx expo export`
- [ ] **Dev-Build auf echten Geräten (iOS + Android)** gegen die Test-API mit allen Schaltern an:
  - [ ] Pakete laufen unter Expo SDK 58 (AdMob, RevenueCat, HealthKit, Health Connect, Widgets, Sentry)
  - [ ] Sandbox-Kauf Monat und Jahr, Wiederherstellen, Kündigen, Webhook kommt an (Admin → Nutzer → Premium)
  - [ ] Paywall zeigt 9,99 € / 99,99 € aus dem Store, Links EULA, AGB, Datenschutz, Impressum
  - [ ] Werbung im Feed (Testanzeigen), Premium blendet sie aus, Einwilligungsdialog in der EU
  - [ ] KI Mentor mit echtem Anthropic-Test-Key: Einwilligung, Antworten, Streaming, Trainingsplan-Vorschlag
        bestätigen, Titel, 👍/👎, Stil, Wochenreview (manuell auslösen)
  - [ ] Konto löschen nach `docs/release/account-deletion.md`
  - [ ] Geburtsdatum und Teen-Konten nach der Testanleitung in `docs/release/age-declaration.md`
  - [ ] Bestehende Beta-Funktionen (Training, Lauf-Tool, Community, Feed) unverändert

## B. Merge-Tag

1. [ ] **Backup + Migrationen:** `scripts/release/repair-migration-journal.ps1` ohne Schalter (Backup, Journal
       reparieren, Probelauf zeigt nur die 10 neuen Migrationen), danach mit `-ApplyNew`.
       Prüfen: `supabase migration list --linked` ohne Abweichungen.
       Achtung: Hat der Ziel-Branch inzwischen neue Migrationen, die schon an der CLI vorbei in Production
       eingespielt wurden, vorher die Prüfung vom 23.12. wiederholen und das Skript um diese Versionen ergänzen.
2. [ ] **Merge** in den Ziel-Branch (`main`), App-Version vorher auf `1.1.0` setzen
       (`apps/mobile/app.json`, `runtimeVersion.policy = appVersion` trennt die Updates sauber).
3. [ ] **Backend deployen** (Railway `grow-api`, Quelle `main`). Neue Variablen gesetzt lassen, alle neuen Schalter
       noch aus. `ACCOUNT_DELETION_ENABLED=true` und `AGE_DECLARATION_ENABLED=true` dürfen sofort an.
       Prüfen: `GET /v1/health`, `GET /v1/monetization/config` liefert alles aus.
4. [ ] **AdMob-App-IDs** in `app.json` eintragen (statt Googles Test-IDs).
5. [ ] **Store-Build** mit EAS (Profil für den Store, Umgebung `production`), TestFlight / interner Test.
       Kurztest wie A, aber gegen Production.
6. [ ] **Einreichen** bei Apple und Google mit Review-Notiz und Demo-Konto (Premium per Admin freigeschaltet).

## C. Nach der Freigabe durch die Stores: Schalter einzeln

Zwischen den Schritten jeweils 1–2 Tage beobachten (Sentry, Admin-Übersichten, Railway-Logs).

1. [ ] `AFFILIATE_ENABLED=true` (vorher `AMAZON_PARTNER_TAG`)
2. [ ] `PREMIUM_ENABLED=true` (vorher RevenueCat-Secrets). Ersten echten Kauf im Admin prüfen.
3. [ ] `MENTOR_PROVIDER=anthropic`, `MENTOR_ENABLED=true` (vorher `ANTHROPIC_API_KEY`, Ausgabenlimit gesetzt)
4. [ ] `ADS_ENABLED=true`
5. [ ] `MENTOR_WEEKLY_REVIEW_ENABLED=true` eine Woche später

Notbremse: Jeden Schalter auf `false` stellen und Railway neu starten; die App blendet die Funktion beim nächsten
Laden aus. Ein Rückbau der Migrationen ist nicht nötig (rein additiv).

## D. Nach 4 Wochen

- [ ] Kosten nachrechnen: Admin → KI Mentor (Tokens) gegen Anthropic-Rechnung, Preise/Limit prüfen
      (`docs/monetization/v1-plan.md` Abschnitt 6)
- [ ] Amazon: mindestens 3 Verkäufe? Sonst Links überarbeiten
- [ ] AdMob Ad-Review-Center durchsehen
