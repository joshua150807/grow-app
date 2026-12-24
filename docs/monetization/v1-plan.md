# Monetarisierung V1: Werbe-Seeds, Amazon-Affiliate, Grow Premium

Stand: 17.12.2026. Entscheidung: **alles zum Release, jeweils mit Kill-Switch**.

## 1. Überblick

| Baustein | Was der Nutzer sieht | Schalter (Backend-Env) |
|---|---|---|
| Werbe-Seeds im Feed | Nach 5 Seeds, dann alle 7 ein Seed „Gesponsert“ (eigene Kampagne) oder „Anzeige“ (AdMob) | `ADS_ENABLED`, `SPONSOR_ADS_ENABLED`, `ADMOB_ENABLED`, `ADS_FEED_INTERVAL`, `ADS_FIRST_SLOT_AFTER`, `ADS_NON_PERSONALIZED_ONLY` |
| Amazon-Affiliate | Button „Bei Amazon ansehen“ in Empfehlungen mit Kennzeichnung „Anzeige · Affiliate-Link“ | `AFFILIATE_ENABLED`, `AMAZON_PARTNER_TAG` |
| Grow Premium | Paywall `/premium`: keine Werbung, später KI-Mentor | `PREMIUM_ENABLED`, `REVENUECAT_*` |

Alle Schalter sind standardmäßig **aus**. Die App fragt `GET /v1/monetization/config`. Ohne Antwort, etwa offline oder bei alten Backends, bleibt alles aus. Ein Schalter auf `false` wirkt ohne App-Update.

Feste Regeln:

- Gesundheits-, Lauf- und Trainingsdaten werden nie für Werbung genutzt. Grow übergibt dem Werbe-SDK keine Keywords und keine Profildaten.
- Ob jemand Premium hat, entscheidet nur das Backend (Tabelle `user_entitlements`). Die App blendet Werbung nur aus Komfortgründen sofort aus.
- Werbung gibt es nur im Haupt-Feed (`app/(tabs)/index.jsx`), nicht in Tools, Chats oder Profilen.

## 2. Entscheidungen

| # | Thema | Entscheidung | Status |
|---|---|---|---|
| E1 | Werbequelle | Eigene Sponsor-Kampagnen (z. B. ESN) haben Vorrang, Google AdMob füllt auf. Strenge Inhaltsfilter. | entschieden |
| E2 | Mentor ohne Premium | Kein Mentor ohne Premium, nur die Paywall (`MENTOR_FREE_DAILY_LIMIT=0`). Premium: 20 Nachrichten/Tag | entschieden (20.12.2026) |
| E3 | Abo-Technik | RevenueCat (StoreKit + Google Play Billing). Ab ca. 2.500 $ Monatsumsatz native Abrechnung prüfen. Das Backend ist anbieterneutral (`source`-Spalte). | entschieden |
| E4 | Preise | **9,99 €/Monat, 99,99 €/Jahr**, zum Start keine Testphase. Rechnung in Abschnitt 6 | entschieden (23.12.2026) |
| E5 | Altersprüfung | Grow fragt kein Alter ab. Deshalb ist `ADS_NON_PERSONALIZED_ONLY=true` Standard: nur nicht-personalisierte Werbung, alle Anfragen als „unter Einwilligungsalter“ markiert. Entschieden (24.12.2026): wie Instagram, Grow ab 13, Teen-Konten 13–17 mit Schutzeinstellungen, KI Mentor ab 16, Geburtsdatum bei der Registrierung (`docs/release/age-declaration.md`), Werbung bleibt nicht-personalisiert. | entschieden, rechtliche Prüfung offen |

## 3. Technik

### Backend (`apps/api`)

| Bereich | Dateien |
|---|---|
| Config und Premium | `modules/monetization/*`, `routes/v1/monetization.ts` |
| Amazon | `modules/affiliate/*`; die Link-Liste steht in `recommendationShopLinks.ts` |
| Sponsor-Kampagnen | `modules/sponsorAds/*` |
| Migrationen | `20270106120000_monetization_entitlements.sql`, `20270106130000_affiliate_click_stats.sql`, `20270106140000_sponsor_ad_campaigns.sql`. Alle Tabellen sind backend-only: RLS an, keine Policies. |
| Rückbau | `docs/monetization/rollback_monetization.sql` |

Endpunkte (alle unter `/v1`):

| Methode | Pfad | Wer |
|---|---|---|
| GET | `/monetization/config` | eingeloggt |
| POST | `/billing/webhooks/revenuecat` | RevenueCat (`Authorization: Bearer <REVENUECAT_WEBHOOK_SECRET>`) |
| POST | `/billing/sync` | eingeloggt (Abgleich nach Kauf/Wiederherstellen) |
| GET/POST/DELETE | `/admin/users/:userId/premium` | Admin/CEO (manuelles Premium, protokolliert) |
| GET | `/recommendations/shop-links` | eingeloggt, 404 wenn aus |
| POST | `/recommendations/:id/shop-click` | eingeloggt, zählt ohne Personenbezug |
| GET | `/ads/sponsored` | eingeloggt, Premium bekommt `[]` |
| POST | `/ads/events` | eingeloggt, Einblendung/Klick einmal pro Person, Kampagne und Tag |
| GET/POST/PATCH | `/admin/ad-campaigns[/:id][/stats]` | Admin/CEO |

Sicherheit:

- Der Webhook ist idempotent über die Event-ID und ignoriert veraltete Events. Ein falsches Secret ergibt 401.
- Für Sponsor-Medien gibt es nur zwei erlaubte Quellen:
  - ein eigener, frischer Upload des Admins (Zweck `post`, noch nicht verwendet);
  - Medien, die schon eine Kampagne nutzt.

  Fremde Fotos aus Posts, Chats oder Stories lassen sich so nicht als Werbung veröffentlichen.

### App (`apps/mobile`)

| Bereich | Dateien |
|---|---|
| Zustand | `features/monetization/*`: Config-Cache in AsyncStorage, Reset beim Logout |
| Feed | `features/feed/ads/*` und `VideoFeed.jsx` |
| Premium | `features/premium/*` und Route `app/premium.jsx` |
| Einstellungen | Abschnitt „PREMIUM & WERBUNG“: Premium und Googles Einwilligungsdialog |
| Admin | `features/admin/screens/AdminAdCampaignsScreen.jsx`, Route `/admin-ad-campaigns`, Kachel „Sponsoren“ im CEO-Dashboard |
| Datenschutz | Abschnitt 3b in `features/legal/screens/PrivacyScreen.jsx` |

Feed-Werbung im Detail (`features/feed/ads/*`, `VideoFeed.jsx`):

- Die Slots werden beim Laden des Feeds geplant: zuerst Sponsor, dann AdMob, sonst entfällt der Slot. Es gibt nie einen leeren Seed.
- Fällt eine Anzeige aus, die noch vor dem Nutzer liegt, wird sie entfernt. Ist sie schon auf dem Bildschirm, erscheint stattdessen eine Premium-Hinweiskarte.
- Wird Werbung per Schalter oder Premium-Kauf abgeschaltet, verschwinden die Slots sofort.

Native Module und alte Builds:

- Die neuen Module `react-native-google-mobile-ads` 16.5.0, `react-native-purchases` 11.1.1 und `expo-tracking-transparency` werden per guarded `require` geladen.
- Alte Builds, die nur ein EAS-Update bekommen, zeigen deshalb keine AdMob-Anzeigen. Die Paywall meldet dort „bitte App aktualisieren“.
- Sponsor-Seeds und Amazon-Links funktionieren auch in alten Builds.

## 4. Setup vor dem Release (Team)

### Google AdMob
1. AdMob-Konto anlegen und die Apps für iOS und Android anlegen.
2. **App-IDs in `apps/mobile/app.json`** im Plugin `react-native-google-mobile-ads` eintragen. Dort stehen zurzeit Googles **Test-IDs**.
3. Eine Native-Anzeigenblock-ID je Plattform anlegen und als EAS-Env setzen:
   - `EXPO_PUBLIC_ADMOB_NATIVE_UNIT_IOS`
   - `EXPO_PUBLIC_ADMOB_NATIVE_UNIT_ANDROID`

   Ohne diese Werte und in Dev-Builds zeigt die App Testanzeigen.
4. **Inhaltsfilter in der Konsole** (Blockierungssteuerung → Sensible Kategorien), alle sperren:
   - Alkohol, Glücksspiel, Dating, sexuelle Inhalte;
   - Abnehmen/Diäten, Schönheitsoperationen, Nahrungsergänzung mit Heilversprechen, Drogen;
   - Politik, Religion, Astrologie, „Schnell reich werden“, Krypto.

   Außerdem die Inhaltseinstufung „G/PG“ wählen. Das Ad-Review-Center wöchentlich prüfen.
5. Datenschutz & Mitteilungen → DSGVO-Mitteilung (UMP) anlegen und veröffentlichen. Sonst erscheint in der EU kein Einwilligungsdialog.
6. `app-ads.txt` auf der Website hinterlegen, die im Store-Eintrag steht.
7. `skAdNetworkItems` in `app.json` um Googles vollständige Liste ergänzen. Zurzeit steht dort nur Googles eigener Eintrag.

### RevenueCat und Stores
1. App Store Connect:
   - Paid-Apps-Vertrag, Steuer und Bank einrichten;
   - Abo-Gruppe „Grow Premium“ mit Monats- und Jahresabo anlegen;
   - Preise 9,99 €/Monat und 99,99 €/Jahr (E4), zum Start kein Einführungsangebot;
   - am Small-Business-Programm teilnehmen (15 % Provision).
2. Google Play Console: Abos mit Basis-Tarifen 9,99 €/Monat und 99,99 €/Jahr anlegen, zum Start ohne Testphase.
3. RevenueCat: ein Projekt mit beiden Apps anlegen.
   - Entitlement `premium` anlegen. Die ID muss `REVENUECAT_ENTITLEMENT_ID` entsprechen.
   - Ein Offering „default“ mit den Paketen Monthly und Annual anlegen.
4. RevenueCat → Integrations → Webhook:
   - URL `https://<api>/v1/billing/webhooks/revenuecat`;
   - Authorization-Header **`Bearer <REVENUECAT_WEBHOOK_SECRET>`**, mindestens 16 Zeichen und zufällig. Das Wort „Bearer“ ist nötig, sonst weist die API den Header ab.
5. Backend-Env (Railway) setzen:
   - `REVENUECAT_WEBHOOK_SECRET` und `REVENUECAT_SECRET_API_KEY` (geheimer v1-Key, **nur Backend**);
   - `REVENUECAT_ENTITLEMENT_ID=premium`.
6. EAS-Env setzen: `EXPO_PUBLIC_REVENUECAT_IOS_KEY` und `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY`. Das sind die öffentlichen SDK-Keys.

### Amazon PartnerNet
1. Bei partnernet.amazon.de anmelden. Das ist kostenlos. Die Website bzw. App angeben.
2. Den Partner-Tag (z. B. `grow-21`) als `AMAZON_PARTNER_TAG` im Backend setzen.
3. Bedingungen:
   - mindestens 3 qualifizierte Verkäufe in 180 Tagen, sonst wird das Konto geschlossen;
   - keine Preise statisch anzeigen;
   - keine Belohnung für Klicks, also **keine Grow Points für Shop-Klicks**;
   - Partner-Hinweis anzeigen. Das ist eingebaut.
4. ASINs nachtragen: In `recommendationShopLinks.ts` stehen zurzeit Amazon-**Suchlinks** mit Tag. Direkte `/dp/<ASIN>`-Links konvertieren besser.

### Build
- Die nativen Module brauchen einen **neuen Store-Build**. Ein EAS-Update reicht nicht.
- Wegen `runtimeVersion.policy = appVersion` sollte die App-Version vorher erhöht werden, z. B. 1.0.11 → 1.1.0. Dann gehen spätere JS-Updates sauber getrennt an alte und neue Builds.
- Reihenfolge beim Launch:
  1. Backend mit Migrationen deployen.
  2. Den neuen Build veröffentlichen.
  3. Die Schalter einzeln einschalten, zuerst `AFFILIATE_ENABLED`, dann `PREMIUM_ENABLED`, dann `ADS_ENABLED`.

## 5. Kampagnen-Ablauf (Sponsor-Seeds)

1. Im CEO-Dashboard unter „Sponsoren“ auf „Neue Kampagne“ tippen.
2. Video oder Bild (9:16, höchstens 60 s), Text, Button und https-Link eintragen und den Zeitraum festlegen.
3. Die Kampagne wird **immer als Entwurf** gespeichert.
4. Ein Admin prüft Inhalt, Link und Partner und tippt auf „Prüfen & live schalten“. Es gibt keine automatische Freigabe.
5. Im Feed erscheint sie als „Gesponsert · <Partner>“. Eine höhere Priorität kommt zuerst. „Max. Einblendungen“ begrenzt die Kampagne.
6. Die Statistik zeigt Einblendungen und Klicks pro Tag, je Person einmal pro Tag. Werbepartner bekommen nur die Summen.

## 6. Kostenschätzung KI-Mentor (für E2/E4)

Annahme: Claude Sonnet mit Prompt-Caching kostet ca. **2,3 US-Cent pro Nachricht** (±50 %).

**Gratis: 3 Nachrichten pro Tag.** Pro Nutzer sind das höchstens 90 Nachrichten bzw. ca. 2,07 $ im Monat.

| Szenario pro 1.000 Gratis-Nutzer | Kosten/Monat |
|---|---|
| Niedrig: 15 % nutzen ihn, ~15 Nachrichten | ca. 50 $ |
| Realistisch: 30 % nutzen ihn, ~30 Nachrichten | ca. 210 $ |
| Hoch: 50 % nutzen ihn, ~60 Nachrichten | ca. 690 $ |
| Worst Case: alle nutzen das Limit täglich aus | ca. 2.070 $ |

**Testphase: 7 Tage Premium.** Die Kosten fallen einmalig pro Nutzer an, weil der Store die Testphase nur einmal zulässt.

| Szenario | pro Nutzer | pro 1.000 Testphasen |
|---|---|---|
| Leicht (~15 Nachrichten) | 0,35 $ | 350 $ |
| Typisch (~50) | 1,15 $ | 1.150 $ |
| Intensiv (~105) | 2,40 $ | 2.400 $ |
| Worst Case (210) | 4,83 $ | 4.830 $ |

**Marge:**

- Bei 4,99 €/Monat bleiben netto ca. 3,55 €, nach MwSt. und 15 % Store-Gebühr. Das deckt den Mentor nicht.

**Preisrechnung (23.12.2026, Grundlage für E4):**

Annahme: Jeder Premium-Nutzer nutzt den Mentor aktiv, Premium-Limit 20/Tag, Mix 50 % leicht, 35 % normal,
12 % intensiv, 3 % am Limit, plus Wochenreview. Das ergibt **ca. 4,20 € pro Premium-Nutzer und Monat**
(+50 % Puffer: 6,30 €; ein Nutzer, der täglich am Limit ist: höchstens ca. 12,90 €). Kurs 1 $ = 0,92 €.
Netto = Preis / 1,19 × 0,85.

| Preis | netto/Monat | Gewinn Ø | Gewinn bei +50 % Kosten |
|---|---|---|---|
| 4,99 €/Monat | 3,56 € | −0,62 € | −2,71 € |
| 7,99 €/Monat | 5,71 € | 1,53 € | −0,57 € |
| **9,99 €/Monat** | 7,14 € | **2,95 €** | **+0,86 €** |
| 79,99 €/Jahr | 4,76 € | 0,58 € | −1,51 € |
| **99,99 €/Jahr** | 5,95 € | **1,77 €** | −0,32 € |

- Keine Testphase zum Start: Eine typische Testphase kostet ca. 1 €, bei ca. 35 % Umwandlung ca. 3 € pro zahlendem
  Kunden. Später mit echten Zahlen neu entscheiden.
- Nach 4 Wochen mit echten Tokens aus der Admin-Übersicht (KI Mentor) nachrechnen. Notbremse ohne Build:
  `MENTOR_PREMIUM_DAILY_LIMIT` auf 15 (höchstens ca. 9,60 € pro Nutzer).
- Falls die KI-Fotoerkennung des Ernährungstools zu Premium gehört, kommt bis ca. 1 € pro Nutzer dazu.
- Bei einem Premium-Limit von 30 Nachrichten/Tag kann ein Intensivnutzer bis ca. 20,90 $ im Monat kosten.
- Hebel:
  - Premium-Limit 15/Tag (höchstens ca. 10,40 $);
  - höherer Preis;
  - für Gratis-Nutzer Claude Haiku statt Sonnet (ca. 0,1 Cent pro Nachricht).
- Alle Limits werden als Env gebaut (Ticket M5).

## 7. Offene Punkte und Folgetickets

- **M5 – KI-Mentor hinter Premium:**
  - **Umgesetzt (20.12.2026) im Mentor-Branch `claude/ki-mentor-grow-planning-1v4cp9`** (Details: `docs/mentor-v1-plan.md`, Abschnitt 12, P1). Die Mentor-Migrationen tragen jetzt `20270120…` und liegen hinter allen bestehenden, eine Kollision gibt es nicht mehr.
  - `MENTOR_DAILY_MESSAGE_LIMIT` ist ersetzt durch `MENTOR_FREE_DAILY_LIMIT` (Default 0 = nur Premium) und `MENTOR_PREMIUM_DAILY_LIMIT` (Default 20). Entscheidung über `monetizationService.isPremium(userId)`. `MENTOR_FREE_MODEL` ist nicht gebaut, weil Free keinen Mentor bekommt.
  - Fehler: `402 MENTOR_PREMIUM_REQUIRED` bzw. `429 MENTOR_DAILY_LIMIT_REACHED`, jeweils mit `details.upgrade_available`. Die App öffnet dann `/premium`.
  - `MENTOR_IN_PREMIUM` hängt an `EXPO_PUBLIC_MENTOR_API_ENABLED`: Die Paywall wirbt nur mit dem Mentor, wenn er im Build eingeschaltet ist (Apple 2.3.1/3.1.2).
- **Account löschen in der App:** gebaut (23.12.2026), hinter `ACCOUNT_DELETION_ENABLED` / `EXPO_PUBLIC_ACCOUNT_DELETION_ENABLED`. Details und Testanleitung: `docs/release/account-deletion.md`.
- **Nutzungsbedingungen/AGB:** Die Paywall verlinkt die Standard-EULA von Apple bzw. die Play-Bedingungen. Eigene AGB mit Abo-Klauseln (Laufzeit, Verlängerung, Kündigung, Widerruf) fehlen und sollten rechtlich erstellt werden.
- **Rechtliche Prüfung** (Datenschutztext 3b, Werbekennzeichnung, Altersfrage zu E5) vor dem Einschalten.
- **App Store Connect:** Privacy Labels um „Tracking“ (nur bei personalisierter Werbung), Käufe und Werbedaten ergänzen. In den Review-Notizen einen Sandbox-Account nennen.
- **Google Play:** Data Safety ergänzen, „Enthält Werbung“ aktivieren, Werbe-ID-Erklärung.
