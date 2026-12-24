# Store-Angaben für das Release mit Premium, Werbung, KI Mentor und Konto löschen

Stand: 23.12.2026. Ergänzt `docs/store-health-declarations.md` (Lauf-Tool), das weiter gilt.

> Entwurf. Store-Angaben, Datenschutzerklärung (App + joingrow.app/datenschutz.html) und tatsächliches
> Verhalten der App müssen übereinstimmen. Vor dem Einreichen rechtlich prüfen lassen.
> Grundlage für die Werbe-SDK-Angaben: Googles Seiten „App store data disclosure“ (iOS, SDK 13.12.0) und
> „Google Play data disclosure“ (abgerufen 23.12.2026). Vor dem Einreichen dort auf Änderungen prüfen.

## Annahmen (so ist die App gebaut)

| Punkt | Stand |
|---|---|
| Werbung | AdMob, **nur nicht-personalisiert** (`ADS_NON_PERSONALIZED_ONLY=true`), kein ATT-Dialog, kein IDFA. Sponsor-Seeds aus eigener Datenbank |
| Tracking (Apple-Definition) | **Nein**, solange `ADS_NON_PERSONALIZED_ONLY=true`. Wird es auf `false` gestellt, muss „Tracking: Ja“ (Geräte-ID, Werbedaten) angegeben werden |
| Käufe | RevenueCat (Apple/Google Abo), Nutzer-ID = Grow-Konto-ID |
| KI Mentor | Nachrichten, Erinnerungen und ausgewählter Kontext gehen an Anthropic (Auftragsverarbeiter). Ausdrückliche Einwilligung im Mentor vor der ersten Nachricht (Apple 5.1.2(i)) |
| Absturzberichte | Sentry, `sendDefaultPii: false`, Daten werden vor dem Senden bereinigt |
| Standort | Nur beim Story-Ortssticker, nur Vordergrund, nur nach Erlaubnis. Gespeichert wird der gewählte Ortsname, nicht die Koordinate |
| Konto löschen | In der App (Einstellungen → Konto löschen), `docs/release/account-deletion.md` |

---

## Apple App Store Connect → App-Datenschutz

Alle Typen: **mit der Identität verknüpft: Ja**, **Tracking: Nein**, sofern nicht anders angegeben.

| Kategorie → Datentyp | Zwecke | Quelle in Grow |
|---|---|---|
| Kontaktinformationen → E-Mail-Adresse | App-Funktionalität | Login |
| Kontaktinformationen → Name | App-Funktionalität | Benutzer- und Anzeigename |
| Andere Daten → Andere Datentypen | App-Funktionalität | Geburtsdatum (Mindestalter 13, Teen-Schutz) |
| Gesundheit & Fitness → Fitness | App-Funktionalität | Training, Läufe (siehe Health-Dokument) |
| Finanzinformationen | – (nicht erhoben, Zahlung läuft über Apple) | |
| Standort → Ungefährer Standort | App-Funktionalität; Werbung durch Drittanbieter (IP-basiert, AdMob) | Story-Ortssticker, AdMob |
| Nutzerinhalte → Fotos oder Videos | App-Funktionalität | Profilbild, Posts, Stories, Chats, Feedback |
| Nutzerinhalte → Audiodaten | App-Funktionalität | Sprachnachrichten |
| Nutzerinhalte → Kundensupport | App-Funktionalität | Feedback, Support-Mails |
| Nutzerinhalte → Andere Nutzerinhalte | App-Funktionalität | Chats, Kommentare, Journal, Notizen, Ziele, Habits, Mentor-Gespräche |
| Kennungen → Benutzer-ID | App-Funktionalität | Konto-ID (auch bei RevenueCat) |
| Kennungen → Geräte-ID | Werbung durch Drittanbieter; Analyse (AdMob, app-/entwicklergebundene Kennung). **Verknüpft: Nein** | AdMob |
| Käufe → Kaufverlauf | App-Funktionalität | Premium-Abo |
| Nutzungsdaten → Produktinteraktion | Werbung durch Drittanbieter; Analyse. **Verknüpft: Nein** | AdMob (Taps, Videoaufrufe) |
| Nutzungsdaten → Werbedaten | Werbung durch Drittanbieter; Analyse. **Verknüpft: Nein** | AdMob |
| Diagnose → Absturzdaten | App-Funktionalität; Analyse. **Verknüpft: Nein** | Sentry, AdMob |
| Diagnose → Leistungsdaten | App-Funktionalität; Analyse; Werbung durch Drittanbieter. **Verknüpft: Nein** | Sentry, AdMob |

Nicht erhoben: Kontakte, Browserverlauf, Suchverlauf, sensible Infos, genauer Standort (die Koordinate verlässt
das Gerät nur für die Ortssuche bei Apple und wird nicht gespeichert), Gesundheitsdaten im medizinischen Sinn.

**Altersfreigabe (Fragebogen):** Nutzergenerierte Inhalte: Ja. Nachrichten/Chat: Ja. Werbung: Ja. Medizinische
oder Behandlungsinformationen: Nein. Inhalte zu Alkohol, Glücksspiel, Gewalt: Nein. Mit Chat und
nutzergenerierten Inhalten landet Grow bei Apple in der Regel bei **13+**, passend zum Mindestalter (siehe E5 unten).
Bei der Frage nach Altersbeschränkung/Jugendschutz angeben: Teen-Konten mit Schutzeinstellungen, KI Mentor ab 16.

---

## Google Play Console → Datensicherheit

**Allgemein:** Daten werden bei der Übertragung verschlüsselt: **Ja**. Nutzer können die Löschung verlangen: **Ja**
(in der App und per E-Mail). Link zur Löschung (Pflichtfeld „Account deletion URL“): eine Seite auf joingrow.app,
z. B. `https://joingrow.app/konto-loeschen.html` mit Anleitung (App → Einstellungen → Konto löschen) und Support-Adresse.

| Datentyp | Erhoben | Geteilt | Optional | Zwecke |
|---|---|---|---|---|
| Persönliche Infos → E-Mail-Adresse | Ja | Nein | Nein | App-Funktionalität, Kontoverwaltung |
| Persönliche Infos → Name | Ja | Nein | Nein | App-Funktionalität |
| Persönliche Infos → Nutzer-IDs | Ja | Nein | Nein | App-Funktionalität, Kontoverwaltung |
| Persönliche Infos → Sonstige Infos (Geburtsdatum) | Ja | Nein | Nein | App-Funktionalität, Kontoverwaltung |
| Gesundheit und Fitness → Fitnessinformationen | Ja | Nein | Ja | App-Funktionalität |
| Standort → Ungefährer Standort | Ja | Ja (AdMob, IP) | Ja | App-Funktionalität, Werbung |
| Finanzinfos → Kaufverlauf | Ja | Nein | Ja | App-Funktionalität |
| Nachrichten → Andere In-App-Nachrichten | Ja | Nein | Ja | App-Funktionalität |
| Fotos und Videos → Fotos, Videos | Ja | Nein | Ja | App-Funktionalität |
| Audio → Sprachaufnahmen | Ja | Nein | Ja | App-Funktionalität |
| App-Aktivitäten → App-Interaktionen | Ja | Ja (AdMob) | Nein | Werbung, Analyse, Betrugsprävention |
| App-Aktivitäten → Andere nutzergenerierte Inhalte | Ja | Nein | Ja | App-Funktionalität (inkl. KI Mentor) |
| App-Infos und Leistung → Absturzprotokolle, Diagnose | Ja | Ja (AdMob) | Nein | Analyse, App-Funktionalität |
| Geräte- oder andere IDs | Ja | Ja (AdMob) | Nein | Werbung, Analyse, Betrugsprävention |

Hinweise:
- Anthropic, RevenueCat, Sentry, Supabase, Railway und Cloudflare R2 sind **Auftragsverarbeiter** → zählt bei Google
  nicht als „Teilen“. AdMob verarbeitet als eigener Verantwortlicher → „Geteilt: Ja“.
- „Enthält Werbung“: **Ja**. Werbe-ID-Erklärung: **Ja, App nutzt die Werbe-ID** (Werbung, Analyse, Betrugsprävention).
  Die Berechtigung `com.google.android.gms.permission.AD_ID` setzt das AdMob-Plugin.
- Zielgruppe und Inhalte: Altersgruppen **13–15, 16–17 und 18+** (nicht unter 13). Damit gilt die Familienrichtlinie
  nicht, Google prüft aber die Angaben für Jugendliche (Werbung bleibt nicht-personalisiert).
- Fragebogen Einstufung (IARC): Nutzerinteraktion Ja, Teilen von Inhalten Ja, Werbung Ja, Käufe Ja.

---

## Notiz für das App Review (Englisch, zum Reinkopieren)

> **Demo account:** [email] / [password]. The account has Grow Premium granted through our admin tool, so all
> Premium features (AI mentor, no ads) can be reviewed without a purchase. To test a purchase, sign in with a
> sandbox Apple ID; the paywall is under Profile → Settings → "Grow Premium".
>
> **Grow Premium** is an auto-renewable subscription (monthly and yearly) handled by Apple. Terms of use (EULA)
> and privacy policy are linked on the paywall. Restoring purchases is on the same screen.
>
> **AI mentor ("KI Mentor", Premium):** Before the first message the app explains which data is sent to our AI
> provider (Anthropic) and asks for explicit consent. The mentor never changes data without the user confirming
> each suggestion. Where to find it: Tools tab → "KI Mentor".
>
> **User-generated content:** Users can report posts, comments, messages and profiles and block other users. Reports
> are reviewed by our team in an admin dashboard. Community guidelines: Profile → Settings → "Community-Regeln".
>
> **Account deletion:** Profile → Settings → "Konto löschen". The account and all data are deleted immediately;
> the screen reminds users to cancel an active subscription in the App Store.
>
> **Ads:** Free users see non-personalised ads in the feed (Google AdMob, no tracking, no ATT prompt). Premium
> removes ads. Health and training data are never used for advertising.
>
> **HealthKit:** see the separate note (running workouts, read only).

---

## Mindestalter und Werbung (Entscheidung E5)

**Entschieden 24.12.2026 (geändert):** Wie bei Instagram: Grow ab **13**, Konten von 13–17 sind Teen-Konten mit
Schutzeinstellungen (unter 16 fest), KI Mentor ab 16, Geburtsdatum bei der Registrierung (gebaut,
`docs/release/age-declaration.md`). Werbung bleibt nicht-personalisiert. Ursprünglicher Vorschlag (überholt):

1. **Mindestalter 16** für Grow (AGB-Entwurf, Altersfreigabe 16+ in beiden Stores). Grund: Chats mit Fremden, KI
   Mentor (Anthropic verlangt für Angebote an Minderjährige zusätzliche Schutzmaßnahmen) und DSGVO-Einwilligungsalter
   in Deutschland (16, Art. 8 DSGVO).
2. **Keine Altersabfrage zum Start.** Stattdessen bei der Registrierung ein Pflicht-Häkchen „Ich bin mindestens 16 Jahre
   alt und akzeptiere die AGB“. Kleines Ticket in der Registrierung, wird nach der Entscheidung umgesetzt.
3. **Werbung bleibt nicht-personalisiert** (`ADS_NON_PERSONALIZED_ONLY=true`). Personalisierte Werbung bringt mehr pro
   Anzeige, bräuchte aber ATT-Dialog, „Tracking: Ja“ in den Store-Angaben und eine belastbare Altersprüfung. Erst
   prüfen, wenn die Werbeeinnahmen relevant werden.

Die App ist mit dem heutigen Stand (Punkt 3) bereits auf der sicheren Seite. Punkte 1 und 2 brauchen deine Entscheidung
und die rechtliche Prüfung.
