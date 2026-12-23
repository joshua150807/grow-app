# Konto löschen in der App (App Store 5.1.1(v))

Stand: 23.12.2026. Hinter Schaltern, Standard aus.

## Ablauf

App: Einstellungen → Sitzung → **Konto löschen** (`/delete-account`).

1. Der Screen zeigt, was gelöscht wird, und warnt: Das Löschen beendet **kein** Store-Abo. Button „Abo verwalten“
   öffnet die Abo-Verwaltung von Apple bzw. Google.
2. Bestätigung: `LÖSCHEN` eintippen, dann ein zweiter Dialog „Endgültig löschen“.
3. `DELETE /v1/account` mit `{ "confirmation": "DELETE" }`, nur für den angemeldeten Nutzer selbst, höchstens 5 Versuche pro Stunde.
4. Danach meldet die App RevenueCat ab und entfernt die Sitzung nur lokal (der Server-Nutzer existiert nicht mehr).

Backend (`apps/api/src/modules/account/accountDeletionService.ts`), jeder Schritt lässt sich gefahrlos wiederholen:

| Schritt | Was | Bei Fehler |
|---|---|---|
| 1 | Dateien: R2 `social/<id>/` (Posts, Stories, Chat-Fotos, Videos), Supabase Storage `profile-avatars/<id>/` und `feedback-images/<id>/` | Abbruch mit 503, nichts gelöscht |
| 2 | RevenueCat-Kunde löschen (nur mit `REVENUECAT_SECRET_API_KEY`) | wird geloggt, Löschen geht weiter |
| 3 | Zeilen ohne Fremdschlüssel: `grow_coin_ledger`, `grow_point_rejections`, `grow_wallets`. `beta_access_codes.used_by` auf `null` (blockiert sonst das Löschen, `ON DELETE NO ACTION`) | Abbruch mit 503 |
| 4 | Auth-Nutzer löschen (Supabase Admin API). Alle übrigen Tabellen hängen per `ON DELETE CASCADE`/`SET NULL` daran | Abbruch mit 503 |

Production am 23.12.2026 lesend geprüft: Alle anderen Verweise auf `auth.users`/`profiles` sind `CASCADE` oder
`SET NULL`. Meldungen (`content_reports.reporter_id`) und Feedback (`feedback.user_id`) bleiben anonym erhalten.
Die Mentor- und Monetarisierungstabellen hängen ebenfalls per `CASCADE` am Nutzer.

## Schalter

- Backend (Railway): `ACCOUNT_DELETION_ENABLED=true`, braucht `SUPABASE_SERVICE_ROLE_KEY`. Ohne Schalter gibt es die Route nicht (404).
- App (EAS): `EXPO_PUBLIC_ACCOUNT_DELETION_ENABLED=true`. Ohne Schalter fehlt der Eintrag in den Einstellungen.
- Reihenfolge: zuerst Backend, dann App. Zeigt eine App den Eintrag, obwohl das Backend aus ist, nennt sie die Support-Adresse.

## Testanleitung (vor dem Einschalten, mit einem Testkonto)

1. Testkonto anlegen, Profilbild setzen, einen Post mit Foto, eine Chatnachricht mit Foto, ein Feedback mit Bild, einen Habit.
2. Optional: Premium per Sandbox kaufen. Der Screen muss „Du hast Grow Premium“ zeigen.
3. Konto löschen. Erwartet: Login-Screen, erneutes Anmelden scheitert.
4. In Supabase lesend prüfen: kein Eintrag in `auth.users`/`profiles` mit der ID, keine Dateien unter
   `profile-avatars/<id>/`, `feedback-images/<id>/`; in R2 nichts unter `social/<id>/`.
5. Beim Chatpartner: Die Unterhaltung zeigt den Nutzer nicht mehr bzw. als gelöscht, die App stürzt nicht ab.
6. RevenueCat: Kunde mit der ID existiert nicht mehr; das Sandbox-Abo läuft im Store weiter (erwartet).

Automatische Tests: `apps/api/tests/accountDeletion.test.ts`, `apps/api/tests/accountDeletion.integration.test.ts`,
`apps/mobile/features/account/accountDeletion.test.cjs`.
