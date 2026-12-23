# Rechtstexte (Entwürfe)

Stand: 23.12.2026. Alle Texte sind Entwürfe und müssen vor dem Release rechtlich geprüft werden.

| Text | Wo | Stand |
|---|---|---|
| Datenschutzerklärung (App) | `apps/mobile/features/legal/screens/PrivacyScreen.jsx` | ergänzt am 23.12.2026: 3c KI Mentor (Anthropic), Sentry, Konto löschen in der App, Mentor-Speicherdauer |
| Datenschutzerklärung (Website) | Repo `Grow-website`, `datenschutz.html` | **muss die Änderungen der App übernehmen** (3b, 3c, Sentry, Konto löschen) |
| AGB / Nutzungsbedingungen | `docs/legal/agb-entwurf.md` | Entwurf; als `joingrow.app/agb.html` veröffentlichen, dann EAS-Env `EXPO_PUBLIC_TERMS_URL` setzen (zeigt den Link in Einstellungen und auf der Paywall) |
| Seite „Konto löschen“ für Google Play | Website, z. B. `joingrow.app/konto-loeschen.html` | Text unten |
| Impressum | `ImprintScreen.jsx` + Website | nach Gewerbeanmeldung/Rechtsform prüfen |

Verträge zur Auftragsverarbeitung (AVV/DPA), jeweils im Dashboard des Anbieters abschließen: Supabase, Railway,
Cloudflare, Sentry, RevenueCat, Anthropic, OpenAI, Expo. Google AdMob: „Google Ads Controller-Controller Data
Protection Terms“ in AdMob akzeptieren.

Vor dem Einschalten des Mentors mit Anthropic klären und in 3c nachtragen: Vertragspartner (Anthropic PBC oder
Anthropic Ireland), Speicherdauer der übermittelten Daten laut Vertrag.

## Text für die Seite „Konto löschen“ (Google Play, Pflicht-URL)

> **Grow-Konto löschen**
>
> So löschst du dein Konto in der App: Profil → Einstellungen (Zahnrad) → Konto löschen → „LÖSCHEN“ eingeben →
> bestätigen.
>
> Gelöscht werden sofort: Profil, Benutzername, Profilbild, Trainingsdaten und Läufe, Gewohnheiten, Ziele, To-dos,
> Journal, Notizen, Leitfragen, Beiträge, Stories, Fotos, Videos, Kommentare, Chats, Freundschaften, Grow Points und
> Coins sowie Gespräche mit dem KI Mentor. Meldungen, die du abgeschickt hast, bleiben ohne Bezug zu deiner Person bis
> zu 12 Monate zur Moderation erhalten.
>
> Ein Abo (Grow Premium) endet dadurch nicht. Kündige es bitte vorher in den Abo-Einstellungen deines Apple- bzw.
> Google-Kontos.
>
> Du kommst nicht mehr in die App? Schreib uns von der E-Mail-Adresse deines Kontos an [Support-E-Mail], dann löschen wir
> dein Konto innerhalb von 30 Tagen.
