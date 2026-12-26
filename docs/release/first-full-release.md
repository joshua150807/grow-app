# Erstes Komplett-Release an die Tester (Version 1.0.11)

Stand: 05.12.2026. Ziel: `claude/keen-ptolemy-c0pa89` kommt nach `main`. Alle Funktionen sind in jedem Build fest aktiv (Training V2, Community, Username-Login über die API, Empfehlungs-Bewertungen, Profil-API). Die Tester sind **interne TestFlight-Tester**, es gibt also kein Apple-Beta-Review.

## Was sich im Code geändert hat

- Die App-Flags `EXPO_PUBLIC_COMMUNITY_ENABLED`, `EXPO_PUBLIC_TRAINING_V2_ENABLED`, `EXPO_PUBLIC_USERNAME_LOGIN_API_ENABLED`, `EXPO_PUBLIC_RECOMMENDATION_RATINGS_ENABLED` und `EXPO_PUBLIC_PROFILE_API_V1_ENABLED` gibt es nicht mehr. Alles ist immer an. Stehen sie noch irgendwo (EAS-Umgebung, `.env`), werden sie ignoriert.
- **Geblieben ist** `EXPO_PUBLIC_DEEP_WORK_SYNC_ENABLED`. Seit dem Bugfix „0 Grow Points für Deep Work“ ist der Sync standardmäßig an; nur `false` schaltet ihn ab (Notschalter).
- Auf dem Server bleiben die Schalter: `COMMUNITY_ENABLED` ist der Notschalter für die Community, `USERNAME_LOGIN_V1_ENABLED` muss an sein, sonst können sich neue Builds nicht mit dem Benutzernamen anmelden.
- Die App-Version steigt auf **1.0.11**. Da `runtimeVersion` an die App-Version gekoppelt ist, bekommen alte Builds (1.0.10 und älter) keine OTA-Updates mit dem neuen Code. Das ist gewollt, denn ihnen fehlen native Module (Push, Bild-Verkleinerung).
- `npm run update:beta` verschickt OTA-Updates an den Kanal `beta` mit den Werten der EAS-Umgebung `production`, nicht mit der lokalen `.env`.

## Reihenfolge

Die Schritte bauen aufeinander auf. Bitte nicht umstellen.

### 1. Datenbank prüfen (Supabase SQL Editor)

Produktions-API und Test-API nutzen **dieselbe** Datenbank. Die Community-Migrationen sollten also schon drin sein. Prüfen mit dieser Abfrage, sie liefert eine Zeile pro Migration:

```sql
select m.migration, m.ok
from (values
  ('training_v2 (Pläne)',            to_regclass('public.training_plans_v2') is not null),
  ('training_v2 (Sessions)',         to_regclass('public.training_sessions_v2') is not null),
  ('recommendation_ratings',         to_regclass('public.recommendation_ratings') is not null),
  ('community_foundation',           to_regclass('public.friendships') is not null),
  ('community_conversations',        to_regclass('public.conversations') is not null),
  ('community_groups',               to_regprocedure('public.community_leave_conversation(uuid, uuid)') is not null),
  ('harden_grow_points_log',         exists (select 1 from pg_policies where tablename = 'grow_points_log' and policyname = 'Grow points log owner read')),
  ('community_reports',              to_regclass('public.content_reports') is not null),
  ('community_push_tokens',          to_regclass('public.push_tokens') is not null),
  ('tool_reordering_foundation',     exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'todos' and column_name = 'sort_position')),
  ('tool_reorder_functions',         exists (select 1 from pg_proc where proname = 'reorder_open_todos')),
  ('reset_sort_position_triggers',   exists (select 1 from pg_trigger where tgname = 'todos_reset_sort_position_on_completion_change')),
  ('habit_collection_reorder',       exists (select 1 from pg_proc where proname = 'reorder_habit_collection_members')),
  ('feedback_importance 1–10',       exists (select 1 from pg_constraint where conname = 'feedback_importance_check' and pg_get_constraintdef(oid) like '%<= 10%'))
) as m(migration, ok)
order by m.ok, m.migration;
```

Alle Zeilen müssen `ok = true` haben. Fehlt eine, spielt die gleichnamige Datei aus `supabase/migrations/` im SQL Editor ein und prüft danach erneut.

### 2. Code nach `main` bringen

- PR `claude/keen-ptolemy-c0pa89` → `main` mergen. `main` hat keine eigenen Commits, es gibt keine Konflikte.
- Nicht enthalten sind das Lauftool (`claude/kind-lovelace-hljut1`) und der KI-Mentor-Branch (`claude/ki-mentor-grow-planning-1v4cp9`). Sie bleiben auf ihren Branches.

### 3. Railway: Produktions-API (`grow-api`)

1. **Branch umstellen:** Der Dienst deployt laut bisheriger Doku von `release/training-v2-beta`. In Railway → `grow-api` → Settings → Source auf **`main`** umstellen. `release/training-v2-beta` ist vollständig in `main` enthalten und wird danach nicht mehr gebraucht.
2. **Variablen prüfen** (Railway → `grow-api` → Variables):

   | Variable | Wert | Hinweis |
   |---|---|---|
   | `NODE_ENV` | `production` | |
   | `SUPABASE_URL`, `SUPABASE_ANON_KEY` | wie bisher | |
   | `SUPABASE_SERVICE_ROLE_KEY` | wie bisher | nur im Backend |
   | `DATABASE_URL` | wie bisher | |
   | `USERNAME_LOGIN_V1_ENABLED` | `true` | **Pflicht**, sonst schlägt der Login in 1.0.11 fehl |
   | `COMMUNITY_ENABLED` | `true` | Notschalter: `false` schaltet die Community sofort ab |
   | `CLIENT_IP_HEADER` | `x-real-ip` | für Rate-Limits pro IP (Railway) |
   | `EXPO_ACCESS_TOKEN` | Token von expo.dev | für Push-Benachrichtigungen, ohne ihn gibt es keine Pushes |
   | `SUPABASE_JWT_SECRET` | wie in der Test-API | nur, falls die Test-API ihn gesetzt hat |

   Am einfachsten öffnest du die Variablen von `grow-api-community-test` daneben und gleichst ab. Bis auf ggf. eigene Werte für die Test-Umgebung sollte alles gleich sein.
3. Nach dem Deploy prüfen:

   ```bash
   curl https://grow-api-production-4995.up.railway.app/v1/health
   ```

### 4. Railway: Test-API (`grow-api-community-test`)

Sie bleibt als Test-Umgebung, z. B. für das Lauftool. Source auf einen eigenen Test-Branch stellen (Vorschlag: `staging`, angelegt von `main`). Neue Features gehen erst dorthin und danach per PR nach `main`.

**Wichtig:** Die Test-API nutzt dieselbe Datenbank wie die Produktion. Eine Migration, die für einen Test eingespielt wird, ist sofort auch in der Produktion. Migrationen müssen deshalb immer abwärtskompatibel sein (nur hinzufügen, nichts umbenennen oder löschen). Mittelfristig lohnt sich ein eigenes Supabase-Projekt für Tests.

### 5. EAS: Werte der Umgebung `production` prüfen

Auf expo.dev → Projekt → Environment variables → `production`:

- `EXPO_PUBLIC_API_URL` = `https://grow-api-production-4995.up.railway.app`
- `EXPO_PUBLIC_SUPABASE_URL` und `EXPO_PUBLIC_SUPABASE_ANON_KEY` gesetzt
- Alte `EXPO_PUBLIC_*_ENABLED`-Einträge können gelöscht werden, sie werden ignoriert.

### 6. Build und TestFlight

Lokal im Ordner `apps/mobile`, nach `git pull` auf `main`. Vorher mit `git log -1 --oneline` prüfen, dass der Merge-Commit oben steht.

```bash
npm install
npx eas build --platform ios --profile beta
npx eas submit --platform ios --latest
```

Ein Build ist Pflicht, OTA reicht nicht, weil sich die App-Version ändert. Für spätere reine JS-Änderungen an diese Tester:

```bash
npm run update:beta -- "Kurze Beschreibung"
```

### 7. Testen vor dem Verteilen

- Login mit Benutzername und Passwort (läuft jetzt über die API)
- Registrierung ohne Beta-Code (Username, Recovery-Mail, Passwort)
- Training V2: Plan anlegen, Training durchführen, abschließen (Abschluss-Animation)
- Community: Freund hinzufügen, Chat, Gruppe erstellen und verlassen, Video teilen und bewerten, Melden, Blockieren
- Push: Nachricht von einem zweiten Account empfangen (App im Hintergrund)
- Feedback mit Bild und Wichtigkeit 10
- Admin-Dashboard: Meldungen sichtbar

## Was danach noch offen ist

- **Vor einem externen Test oder App-Store-Release** (Apple Guideline 1.2 für Chats): Datenschutzerklärung um die Community ergänzen, Community-Regeln dauerhaft abrufbar machen und einen Support-Kontakt in der App anbieten. Details in `docs/community/beta-readiness.md`, Punkte 1–3. Für interne Tester nicht nötig.
- **Android-Push** braucht Firebase (FCM), ebenfalls in `docs/community/beta-readiness.md`, Punkt 4.
- `harden_grow_points_log` hatte denselben Zeitstempel wie `community_groups` und war deshalb in der Datenbank nie eingespielt worden. Die Datei heißt jetzt `20261203120001_harden_grow_points_log.sql` und wurde am 05.12.2026 per SQL Editor eingespielt.
- Die alte Datenbank-Funktion `get_auth_email_for_username` (Benutzername → E-Mail) nutzt 1.0.11 nicht mehr. Wenn niemand mehr eine ältere Version nutzt, sollte sie entfernt werden, weil sie E-Mail-Adressen preisgibt.
- Deep-Work-Sync ist standardmäßig an. Nach dem nächsten Update eine Session ≥ 15 Minuten testen und prüfen, ob die Grow Points ankommen.
