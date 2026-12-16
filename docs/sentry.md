# Crash-Reporting mit Sentry

Sentry erfasst Abstürze und Fehler der App (JavaScript **und** native iOS-/Android-Abstürze)
und zeigt sie im Dashboard: **https://grow-21.sentry.io** → Projekt `react-native` (Region EU, Frankfurt).

## Was eingebaut ist

- Paket `@sentry/react-native` mit Expo-Plugin (`app.json`) und `getSentryExpoConfig` (`metro.config.js`).
- Start in `app/_layout.jsx` über `lib/sentry.js`, UI-Fehler aus `RootErrorBoundary` werden mitgemeldet.
- Aktiv nur in echten Builds mit nativem Sentry-Modul. In der Entwicklung und in alten Builds
  (bis TestFlight 1.0.11 (52)) ist Sentry aus. EAS-Updates sind dort also gefahrlos.
- Umgebung (`environment`) = EAS-Kanal, z. B. `community-testflight`.

## Datenschutz

- Gesendet wird: Fehler/Stacktrace, Gerät, iOS-Version, App-Version, die letzten Schritte
  (Navigation, Netzwerkaufrufe **ohne** Query-Strings) und die pseudonyme Supabase-User-ID.
- **Nicht** gesendet: Name, E-Mail, IP-Adresse, Screenshots, Bildschirmaufbau, Konsolen-Logs,
  Eingaben, Request-Inhalte, signierte Speicher-URLs. Kein Session Replay, kein Tracing.
- Datenschutzerklärung ergänzen: Sentry (Functional Software Inc.) als Auftragsverarbeiter,
  Datenspeicherung in der EU, Zweck: Fehleranalyse und Stabilität. AV-Vertrag (DPA) in Sentry
  unter Settings → Legal & Compliance abschließen.

## Auth-Token (für lesbare Code-Zeilen)

Der Token ist geheim und gehört **nie** ins Repo oder in einen Chat.

1. Sentry → Settings → Auth Tokens → *Create New Token* (Organization Token).
2. expo.dev → Projekt → Environment variables → `SENTRY_AUTH_TOKEN`, Sichtbarkeit **Secret**,
   für jede Umgebung, aus der gebaut wird (mindestens `production`).
   Ohne Token schlägt der Upload-Schritt im iOS-Build fehl.
3. Lokal für EAS-Updates: `apps/mobile/.env.local` → `SENTRY_AUTH_TOKEN=...`
   (`.env*.local` ist in `.gitignore`). `npm run update:community` lädt die Source Maps danach
   automatisch hoch; fehlt der Token, erscheint nur ein Hinweis.

## Neuer Build nötig

Sentry ist ein natives Modul. Erst ab dem nächsten Build (z. B. `eas build --profile
community-testflight`) kommen Berichte an. Test: App öffnen und in Sentry unter *Issues* prüfen,
ob nach einem absichtlichen Fehler ein Eintrag erscheint (dafür kurz einen Test-Button einbauen
und vor dem Release wieder entfernen).
