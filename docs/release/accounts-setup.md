# Konten einrichten: Schritt für Schritt

Stand: 23.12.2026. Reihenfolge so einhalten: Jeder Schritt liefert Werte für den nächsten.
Werte, die hier mit **geheim** markiert sind, nur in Railway bzw. EAS eintragen, nie in Code, Chat oder Git.

Feste Werte von Grow:

| Was | Wert |
|---|---|
| Bundle-ID / Paketname | `app.joingrow.grow` (iOS und Android) |
| Produktions-API | `https://grow-api-production-4995.up.railway.app` |
| Website | `https://joingrow.app` |
| Preise (E4) | 9,99 €/Monat, 99,99 €/Jahr, keine Testphase |

## 0. Voraussetzungen (du)

- [ ] Gewerbe angemeldet, Geschäftskonto, Steuernummer bzw. USt-IdNr.
- [ ] Apple: Developer-Account läuft auf die Firma oder bleibt Einzelperson (Wechsel zu Organisation braucht eine
      D-U-N-S-Nummer, kostenlos, ca. 1–2 Wochen).
- [ ] Impressum und Datenschutz auf der Website an die Firma angepasst.

## 1. App Store Connect

1. **Verträge:** Business → „Paid Apps“-Vertrag akzeptieren, Bankkonto und Steuerformulare (W-8BEN bzw. W-8BEN-E für
   die Firma) ausfüllen. Ohne „Active“-Status lassen sich keine Abos kaufen, auch nicht in der Sandbox.
2. **Small Business Program:** developer.apple.com/app-store/small-business-program → beantragen (15 % statt 30 %).
3. **Abo-Gruppe:** App → Monetarisierung → Abonnements → Gruppe „Grow Premium“ anlegen.
   - Abo 1: Referenzname „Premium Monatlich“, Produkt-ID `grow_premium_monthly`, Dauer 1 Monat, Preis 9,99 €.
   - Abo 2: Referenzname „Premium Jährlich“, Produkt-ID `grow_premium_yearly`, Dauer 1 Jahr, Preis 99,99 €.
   - Beide in derselben Gruppe (dann ist Wechsel Monat ↔ Jahr ein Up-/Downgrade statt Doppelabo).
   - Lokalisierung Deutsch: Anzeigename „Grow Premium“, Beschreibung „KI Mentor und keine Werbung“.
   - Kein Einführungsangebot.
   - Screenshot der Paywall für die Prüfung hochladen (geht mit Dev-Build).
4. **App-Datenschutz, Altersfreigabe, Review-Notiz:** aus `docs/release/store-privacy-declarations.md` übernehmen.
5. **In-App-Kauf-Schlüssel für RevenueCat:** Benutzer und Zugriff → Integrationen → In-App-Kauf → Schlüssel erstellen
   (.p8 herunterladen, **geheim**, Key-ID und Issuer-ID notieren).
6. **Sandbox-Tester:** Benutzer und Zugriff → Sandbox → Tester anlegen (für eigene Tests und optional für die Review).
7. **App Store Server Notifications** sind nicht nötig, RevenueCat übernimmt das (in RevenueCat Schritt 4 aktivieren).

## 2. Google Play Console

1. **Zahlungsprofil:** Einstellungen → Zahlungsprofil anlegen bzw. auf die Firma umstellen, Bankkonto.
2. **Servicegebühr 15 %:** Google berechnet für Abos automatisch 15 %, keine Anmeldung nötig.
3. **Abos:** App → Monetarisieren → Abos:
   - `grow_premium_monthly` mit Basis-Tarif `monthly` (automatische Verlängerung, 1 Monat, 9,99 €).
   - `grow_premium_yearly` mit Basis-Tarif `yearly` (1 Jahr, 99,99 €).
   - Keine Angebote/Testphasen.
4. **Dienstkonto für RevenueCat:** Google Cloud Console → Dienstkonto anlegen, JSON-Schlüssel herunterladen
   (**geheim**), in Play Console → Nutzer und Berechtigungen einladen mit „Finanzdaten ansehen“ und „Bestellungen und
   Abos verwalten“. RevenueCat-Anleitung „Google Play service credentials“ folgen; die Freischaltung dauert bis zu 36 Std.
5. **Echtzeit-Benachrichtigungen (RTDN):** in RevenueCat unter Google-App „Connect to Google“ einrichten.
6. **Datensicherheit, Zielgruppe, Werbe-ID, Seite „Konto löschen“:** `docs/release/store-privacy-declarations.md`.
7. **Lizenztester:** Einstellungen → Lizenztests → eigene Google-Konten eintragen (Testkäufe ohne Abbuchung).

## 3. RevenueCat (app.revenuecat.com)

1. Projekt „Grow“ anlegen.
2. **Apps hinzufügen:**
   - iOS (App Store): Bundle-ID `app.joingrow.grow`, In-App-Kauf-Schlüssel (.p8, Key-ID, Issuer-ID) aus 1.5.
   - Android (Play Store): Paketname `app.joingrow.grow`, Dienstkonto-JSON aus 2.4.
3. **Produkte** importieren (alle vier aus 1.3 und 2.3).
4. **Entitlement:** ID exakt `premium` (muss `REVENUECAT_ENTITLEMENT_ID` entsprechen), alle vier Produkte zuordnen.
5. **Offering:** ID `default`, als „Current“ markieren. Pakete: `$rc_monthly` → beide Monatsprodukte,
   `$rc_annual` → beide Jahresprodukte. Die Paywall liest genau dieses Offering.
6. **Webhook:** Integrations → Webhooks → neu:
   - URL `https://grow-api-production-4995.up.railway.app/v1/billing/webhooks/revenuecat`
   - Authorization-Header: `Bearer <REVENUECAT_WEBHOOK_SECRET>` (mind. 16 zufällige Zeichen, z. B. mit
     `openssl rand -hex 24` erzeugen, **geheim**; das Wort `Bearer` gehört dazu)
   - Umgebung: Production und Sandbox (Sandbox-Käufe der Tester sollen auch ankommen).
7. **API-Keys:** Project settings → API keys:
   - öffentliche SDK-Keys iOS (`appl_…`) und Android (`goog_…`) → EAS (siehe unten), nicht geheim.
   - Secret API Key **v1** (`sk_…`) → Railway `REVENUECAT_SECRET_API_KEY`, **geheim**.
8. **Datenschutz:** Project settings → Data Processing Agreement akzeptieren. „Customer deletion“ ist im Backend
   eingebaut (Konto löschen).

## 4. Google AdMob (admob.google.com)

1. Konto anlegen (mit derselben Firma/Bank wie Play), Zahlungsprofil.
2. **Apps hinzufügen:** iOS und Android, jeweils „im Store veröffentlicht?“ → erst „Nein“, nach Release verknüpfen.
   App-IDs (`ca-app-pub-…~…`) notieren → `apps/mobile/app.json` (beim Merge, nicht geheim).
3. **Anzeigenblöcke:** pro App einen „Nativ“-Block „Feed“ → IDs (`ca-app-pub-…/…`) → EAS-Env.
4. **Blockierungseinstellungen:** Sensible Kategorien und Inhaltseinstufung laut `docs/monetization/v1-plan.md`
   Abschnitt 4, Schritt 4.
5. **Datenschutz und Mitteilungen:** DSGVO-Mitteilung (UMP) erstellen und veröffentlichen, beide Apps auswählen.
   Optionen: „Zustimmen“ und „Optionen verwalten“, Sprache Deutsch.
6. **app-ads.txt:** Publisher-ID → `docs/release/admob-setup.md`.
7. Datenschutz-Bedingungen „Google Ads Controller-Controller Data Protection Terms“ akzeptieren (Konto → Einstellungen).

## 5. Amazon PartnerNet (partnernet.amazon.de)

1. Anmelden mit Website `https://joingrow.app` und App-Namen, Themen „Sport & Fitness“, Traffic „App“.
2. Tracking-ID (z. B. `grow-21`) → Railway `AMAZON_PARTNER_TAG` (nicht geheim).
3. Innerhalb von 180 Tagen 3 qualifizierte Verkäufe, sonst schließt Amazon das Konto. Daher `AFFILIATE_ENABLED` erst
   einschalten, wenn der Release unmittelbar bevorsteht.
4. Danach: Produkte auswählen und ASINs nachtragen (`recommendationShopLinks.ts`), ich baue das dann ein.

## 6. Anthropic (console.anthropic.com)

1. Organisation „Grow“ anlegen, Firmendaten, Zahlungsmethode, Guthaben aufladen (Prepaid) oder Rechnung.
2. **Limits:** Settings → Limits → monatliches Ausgabenlimit setzen (Startwert: Premium-Nutzer × 6 € als Puffer,
   mindestens 50 $). Benachrichtigung bei 50 % und 80 %.
3. **Workspace** „Grow Production“ anlegen, nur darin einen API-Key erstellen → Railway `ANTHROPIC_API_KEY`
   (**geheim**). Für Tests einen zweiten Workspace „Grow Test“ mit eigenem Key und kleinem Limit.
4. **Datenschutz:** Die kommerziellen Bedingungen enthalten den Auftragsverarbeitungsvertrag (DPA); prüfen, dass er
   akzeptiert ist, und Vertragspartner/Speicherdauer in Datenschutz 3c nachtragen (`docs/legal/README.md`).
5. Zero-Data-Retention ist nicht nötig, aber bei Bedarf beim Anthropic-Vertrieb anfragbar.

## 7. Sentry (nur prüfen)

- DPA unter Settings → Legal & Compliance akzeptiert? Region EU? (`docs/sentry.md`)

---

## Variablen-Übersicht

### Railway (Produktions-API `grow-api`)

| Variable | Wert | Geheim | Wann |
|---|---|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | existiert schon | ja | – |
| `ACCOUNT_DELETION_ENABLED` | `true` | nein | Merge-Tag |
| `AGE_DECLARATION_ENABLED` | `true` | nein | Merge-Tag (nach der Migration) |
| `AFFILIATE_ENABLED` | `true` | nein | Launch, Schritt 1 |
| `AMAZON_PARTNER_TAG` | Tracking-ID | nein | vor `AFFILIATE_ENABLED` |
| `PREMIUM_ENABLED` | `true` | nein | Launch, Schritt 2 |
| `REVENUECAT_WEBHOOK_SECRET` | zufällig, ≥ 16 Zeichen | ja | vor `PREMIUM_ENABLED` |
| `REVENUECAT_SECRET_API_KEY` | `sk_…` | ja | vor `PREMIUM_ENABLED` |
| `REVENUECAT_ENTITLEMENT_ID` | `premium` (Standard) | nein | – |
| `ANTHROPIC_API_KEY` | `sk-ant-…` | ja | vor `MENTOR_ENABLED` |
| `MENTOR_PROVIDER` | `anthropic` | nein | Launch, Schritt 3 |
| `MENTOR_ENABLED` | `true` | nein | Launch, Schritt 3 |
| `MENTOR_WEEKLY_REVIEW_ENABLED` | `true` | nein | eine Woche nach Mentor-Start |
| `ADS_ENABLED` | `true` | nein | Launch, Schritt 4 |
| `ADS_NON_PERSONALIZED_ONLY` | `true` (Standard) | nein | – |

Alle anderen `MENTOR_*` und `ADS_*` haben passende Standardwerte (`apps/api/.env.example`).

### EAS (Umgebung `production`, gilt für den neuen Store-Build)

| Variable | Wert | Sichtbarkeit |
|---|---|---|
| `EXPO_PUBLIC_REVENUECAT_IOS_KEY` | `appl_…` | Plain text |
| `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY` | `goog_…` | Plain text |
| `EXPO_PUBLIC_ADMOB_NATIVE_UNIT_IOS` | `ca-app-pub-…/…` | Plain text |
| `EXPO_PUBLIC_ADMOB_NATIVE_UNIT_ANDROID` | `ca-app-pub-…/…` | Plain text |
| `EXPO_PUBLIC_MENTOR_API_ENABLED` | `true` | Plain text |
| `EXPO_PUBLIC_ACCOUNT_DELETION_ENABLED` | `true` | Plain text |
| `EXPO_PUBLIC_AGE_DECLARATION_ENABLED` | `true` | Plain text |
| `EXPO_PUBLIC_TERMS_URL` | `https://joingrow.app/agb.html` | Plain text |

`EXPO_PUBLIC_*`-Werte landen in der App und sind deshalb nie geheim. Geheime Keys gehören nur nach Railway.
