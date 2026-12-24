# Creator-System – Inbetriebnahme

Alles ist standardmäßig **aus** (`CREATOR_ENABLED=false`): Creator-Routen antworten mit 404, die App zeigt dann
keinen Einstieg. Die Admin-Seite „Creator“ im CEO-Dashboard funktioniert trotzdem (zum Vorbereiten).

Reihenfolge: erst auf einer Test-/Staging-Umgebung bzw. mit TestFlight testen, dann Produktion. Nichts davon ist
bisher passiert.

## 1. Datenbank (Supabase SQL-Editor, Produktion)

Voraussetzung (geprüft am 24.12.2026, nur lesend): `creator_applications`, `creators` und
`review_creator_application` existieren, `creator_videos` noch nicht, `videos.id` ist `uuid`.

1. Inhalt von `supabase/migrations/20270125120000_creator_videos.sql` ausführen (läuft in einer Transaktion,
   nur additiv).
2. Kontrolle:
   ```sql
   select to_regclass('public.creator_videos'), to_regclass('public.creator_admin_actions');
   select pg_get_constraintdef(oid) from pg_constraint where conname = 'social_media_uploads_purpose_check';
   ```
3. Meldet die Supabase-API danach PGRST205/PGRST202: Checkliste „Backend-only-Tabellen und die Supabase-API“
   in `docs/architecture-security-review-notes.md`.

Rückbau: `docs/creator/rollback_creator_videos.sql` (nimmt alle Creator-Videos aus dem Feed, löscht die neuen
Tabellen und die Creator, die ohne Antrag Creator geworden sind).

## 2. Cloudflare R2

Freigegebene Videos werden in den **öffentlichen Feed-Bucket** kopiert (dort, wo die bisherigen 432 Feed-Videos
liegen, `https://pub-843b48cbefa94035b8a5757dc4d4d784.r2.dev`), unter `creator/<userId>/<videoId>.mp4|.mov|.jpg`.
Nicht freigegebene Videos liegen nur im privaten Social-Bucket.

- Der API-Schlüssel (`R2_ACCESS_KEY_ID`/`R2_SECRET_ACCESS_KEY`) braucht **Schreib- und Löschrechte** auf den
  Feed-Bucket, zusätzlich zum Social-Bucket.

## 3. Railway (API)

| Variable | Wert |
|---|---|
| `R2_FEED_BUCKET` | Name des öffentlichen Feed-Buckets |
| `R2_FEED_PUBLIC_URL` | `https://pub-843b48cbefa94035b8a5757dc4d4d784.r2.dev` (https, ohne `/` am Ende) |
| `R2_FEED_JURISDICTION` | nur setzen, wenn der Bucket eine Jurisdiction hat (z. B. `eu`), sonst leer lassen |
| `SOCIAL_ENABLED` | `true` (Uploads laufen über `/v1/social/media`) |
| `CREATOR_ENABLED` | zuletzt auf `true` |

Ohne Feed-Bucket funktioniert alles außer der Freigabe: Sie antwortet dann mit 503
`CREATOR_FEED_STORAGE_UNAVAILABLE`, und nichts wird veröffentlicht.

## 4. Test (TestFlight / Entwicklungs-Build)

1. Testkonto: Profil → Einstellungen → „Creator werden“ → Creator-Regeln lesen, Haken, „Creator werden“
   → sofort Creator-Studio, Profil zeigt das Abzeichen.
2. „Video hochladen“ (oder Profil → „+“ → „Creator-Video“) → Hochformat-Video (≤ 90 s) → Fortschritt → „In Prüfung“.
   Admins bekommen eine Push-Nachricht (nur, wenn vorher nichts in der Queue war).
3. Dashboard → „Creator“ → „Videos“ → abspielen → freigeben (Titel anpassbar) → Video im Feed mit Creator-Name,
   Tippen öffnet das Profil; Tab „Videos“ zeigt es.
4. Ablehnen mit Grund → Creator sieht den Grund unter „Meine Videos“.
5. Zurückziehen eines Live-Videos → verschwindet aus Feed und Profil.
6. Dashboard → „Creator“ → „Creator“ → sperren → alle Videos weg, Upload gesperrt; entsperren → freigegebene wieder da.
7. Mehrere Videos hintereinander hochladen (Limit 100 pro Tag).

## 5. Noch offen

- Account-Löschung (Mentor-Branch): vor dem Löschen des Auth-Users
  `createCreatorVideoService().purgeFeedFiles(userId)` aufrufen. Die DB-Seite (Feed-Zeilen deaktivieren)
  erledigt schon der Trigger `creator_deactivate_videos_on_delete`.
- Datenschutzerklärung: Creator-Videos, Speicherung der Zustimmung zu den Creator-Regeln.
- Creator-Regeln rechtlich prüfen lassen (`creator-terms.md`).
