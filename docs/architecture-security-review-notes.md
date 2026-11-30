# Architektur- und Security-Review Notizen

## Kurzeinschaetzung

Die App kann fuer eine Beta funktionieren, ist aber stark auf schnelle Umsetzung optimiert. Fuer Produktion fehlt eine klare Backend-Grenze, in der Validierung, Autorisierung, Businesslogik, Logging und Datenzugriff zentral kontrolliert werden.

Aktuell spricht der Client an vielen Stellen direkt mit Supabase-Tabellen. Das ist nicht automatisch falsch, bedeutet aber: Die eigentliche Sicherheit muss konsequent ueber Supabase RLS, Policies, Constraints, RPCs und Storage-Regeln abgesichert sein.

## Hauptkritikpunkte

- Datenzugriff ist ueber viele Feature-Services verteilt.
- Es gibt keine klassische Backend-Struktur mit Routes, Services, Repositories und zentraler Validation.
- Businesslogik liegt teils im Client, teils in Supabase RPCs, teils in einzelnen Services.
- Direkte Supabase-Zugriffe koppeln den Client stark an Tabellenstruktur und Supabase.
- Clientseitige Checks sind keine echte Sicherheit.
- Admin-Zugriff darf nicht nur clientseitig ueber Rollenpruefung abgesichert sein.

## Validierung

Es gibt punktuelle Checks in Formularen und Services, aber keine systematische Validierungsschicht.

Fehlende bzw. unklare Punkte:

- zentrale Schema-Validation, z. B. Zod, Valibot oder aehnlich
- maximale Laengen fuer User-Eingaben
- erlaubte Zeichen fuer sensible Felder wie Usernames
- serverseitige Typ- und Plausibilitaetspruefung
- einheitliche Fehlerbehandlung
- Schutz vor ueberlangen Payloads, Spam und Storage-Missbrauch

Wichtig: React Native fuehrt Text nicht wie HTML im Browser aus. Trotzdem koennen gespeicherte Eingaben spaeter problematisch werden, z. B. in WebViews, Admin-Dashboards, Markdown/HTML-Renderern, E-Mails oder Exporten.

## Injection

Klassische SQL Injection ist hier vermutlich nicht das groesste Problem, weil Supabase Query Builder genutzt wird und keine rohen SQL-Strings aus User-Input gebaut werden.

Das groessere Risiko liegt bei:

- fehlender serverseitiger Validierung
- fehlenden oder falschen RLS-Policies
- unzureichender Objekt-Autorisierung
- Mass Assignment
- kaputter Datenintegritaet
- Storage- und Upload-Missbrauch

## Autorisierung und RLS

Die zentrale Frage ist nicht, ob der Client prueft, sondern ob die Datenbank es erzwingt.

Fuer jede Tabelle sollte geprueft werden:

- Ist RLS aktiviert?
- Duerfen User nur ihre eigenen Datensaetze lesen?
- Duerfen User nur ihre eigenen Datensaetze schreiben/aendern/loeschen?
- Sind Admin-Operationen serverseitig ueber Rollen abgesichert?
- Kann ein User fremde IDs an Updates oder Deletes uebergeben?
- Sind Storage-Buckets mit passenden Policies geschuetzt?

Clientseitige Admin-Pruefung ist nur UX. Echte Sicherheit muss in Supabase Policies oder in einem eigenen Backend liegen.

### RLS-Audit 2026-11-30 (Produktion `wuilllpzdnnalavqkopx`)

Ergebnis:

- Keine Tabelle in `public` ohne RLS, auf die `anon`/`authenticated` Rechte haben. Keine Views.
- Owner-Policies mit `roles=public` (affirmations, daily_planner_events, goals, habits,
  habit_completions, journal_entries, notes, step_counts, todos, tool_usage_events,
  training_sessions, training_session_exercises) pruefen alle `auth.uid() = user_id`. Ohne Login
  ist `auth.uid()` null, also gibt es keine Treffer. Sicher. Optional spaeter auf `to authenticated`
  umstellen.
- `creator_applications`: eigene bzw. Admin-Policies, keine Policy fuer `anon`. Sicher. Die breiten
  Tabellen-Grants sind Supabase-Standard, geschuetzt wird ueber RLS.
- **Befund `videos`:** "Anyone can read videos" (`using true`) machte auch inaktive Videos samt
  `video_url` ohne Login lesbar. Behoben mit Migration `20261130120000_restrict_videos_read_policy.sql`:
  oeffentlich nur `is_active = true`, Admin/CEO lesen alles.

Noch offen (naechste Pruefung): SECURITY-DEFINER-Funktionen, die `anon`/`authenticated` aufrufen
duerfen (z. B. `award_video_watch_point`, `get_admin_video_analytics`), und Storage-Policies.

Audit-Abfrage zum Wiederholen (read-only):

```sql
select 'NO_RLS' as befund, c.relname as tabelle,
       string_agg(distinct g.grantee || ':' || g.privilege_type, ', ') as details
from pg_class c
join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
join information_schema.role_table_grants g
  on g.table_schema = 'public' and g.table_name = c.relname and g.grantee in ('anon', 'authenticated')
where c.relkind in ('r', 'p') and not c.relrowsecurity
group by c.relname
union all
select 'POLICY', tablename, policyname || ' | ' || cmd || ' | roles=' || array_to_string(roles, ',')
       || ' | using=' || coalesce(qual, '-') || ' | check=' || coalesce(with_check, '-')
from pg_policies
where schemaname = 'public'
  and ('anon' = any(roles) or 'public' = any(roles) or qual = 'true' or with_check = 'true')
union all
select 'VIEW', c.relname, coalesce(array_to_string(c.reloptions, ','), 'security_invoker nicht gesetzt')
from pg_class c join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
where c.relkind = 'v'
order by 1, 2;
```

### Backend-only-Tabellen und die Supabase-API (PostgREST)

Regeln fuer neue Tabellen:

- Neue Tabellen spricht das Backend **direkt ueber Postgres** an (`getPgPool()`/Drizzle, wie
  Training V2, Habit Collections und Empfehlungs-Bewertungen), nicht ueber supabase-js/PostgREST.
  Das ist unabhaengig vom PostgREST-Schema-Cache, und kritische Logik gehoert ins Backend.
- Die App nutzt neue Tabellen nicht direkt per supabase-js, sondern ueber `/v1` im Backend.
- Backend-only-Tabellen: RLS aktivieren, keine Client-Policy, Schreibrechte nur fuers Backend.
- Funktionen, die Daten mehrerer Nutzer liefern, nie per `grant execute` an Clients freigeben.
- Nach dem Ausfuehren einer Migration die Railway-Logs auf `PGRST20x` pruefen, wenn das neue
  Feature das erste Mal aufgerufen wird.

#### Vorfall 2026-11-29/30: haengender PostgREST-Listener

Symptom: Fuer die neue Tabelle `recommendation_ratings` lieferte die Supabase-API `PGRST205`
("Could not find the table ... in the schema cache"), fuer eine neue Funktion `PGRST202`, obwohl
beide existierten. `notify pgrst, 'reload schema'` blieb wirkungslos. In den PostgREST-Logs stand
kein "Schema cache loaded", nur "Warp server error: Thread killed by timeout manager".

Ursache: Die Listener-Verbindung von PostgREST (`LISTEN "pgrst"`, Rolle `authenticator`) war in
Postgres noch offen, PostgREST hat auf Benachrichtigungen aber nicht mehr reagiert. Der
Schema-Cache blieb deshalb auf altem Stand. **Nicht** die Ursache waren die Tabellenrechte (der
SELECT-Grant aus Migration `20261130090000` ist harmlos und bleibt, die Funktion
`get_recommendation_rating_summary` ist entfernt) und Timeouts (der Cache laedt in ca. 200 ms).

Diagnose-Checkliste (alles read-only, im Supabase SQL Editor bzw. Browser):

1. Existiert das Objekt? `select to_regclass('public.<tabelle>');` bzw. `to_regprocedure(...)`.
2. Kennt die API es? Im Browser:
   `https://<ref>.supabase.co/rest/v1/<tabelle>?select=*&limit=1&apikey=<publishable key>`.
   `[]` oder Daten heisst ok, `PGRST205` heisst nicht im Cache.
3. Gibt es den Listener?
   `select pid, backend_start, query from pg_stat_activity where usename = 'authenticator' and query like 'LISTEN%';`
4. Reagiert er? Zaehlerstand vor und ca. 15 s nach `notify pgrst, 'reload schema';` vergleichen:
   `select calls from pg_stat_statements s join pg_roles r on r.oid = s.userid where r.rolname = 'authenticator' and s.query like '%all_relations%';`
   Bleibt die Zahl gleich, haengt der Listener.

Fix (loescht keine Daten, andere Verbindungen laufen weiter):

```sql
select pg_terminate_backend(pid)
from pg_stat_activity
where usename = 'authenticator' and query like 'LISTEN%';
```

PostgREST verbindet sich danach neu und laedt den Schema-Cache. Danach Schritt 2 und 4 wiederholen:
Der Zaehler steigt, die REST-Abfrage liefert `[]`. Erst wenn das nicht hilft: Projekt zu einer
ruhigen Zeit neu starten (Project Settings -> General -> Restart project; kurzer Ausfall der API)
oder den Supabase-Support kontaktieren.

## Lost Updates und Race Conditions

Blindes `update()` kann zu Lost Updates fuehren. Wenn zwei Geraete denselben Datensatz bearbeiten, gewinnt meistens der letzte Schreibvorgang.

Moegliche Gegenmassnahmen:

- `updated_at` beim Update pruefen
- `version`-Spalte fuer optimistic concurrency
- kritische Mutationen als RPC/Transaktion
- eindeutige Constraints fuer parallele Inserts
- nach Mutationen gezielt neu laden oder Realtime nutzen

## Performance-Risiken

Moegliche Engpaesse:

- fehlende Pagination bei wachsenden Listen
- haeufiges `select('*')`
- mehrere Roundtrips pro Screen
- clientseitige Aggregation fuer Admin/Analytics
- viele kleine Analytics-Writes
- fehlende Indizes auf haeufig genutzten Spalten

Wichtige Index-Kandidaten:

- `user_id`
- `video_id`
- `created_at`
- `is_active`
- `role`
- `tool_id`
- Foreign Keys wie `plan_id` und `day_id`

Admin-Dashboards und Analytics sollten langfristig eher ueber Views, RPCs oder ein Backend aggregiert werden.

## Datenintegritaet

Fuer Produktion sollten wichtige Regeln nicht nur im Client stehen.

Pruefen:

- Foreign Keys
- Unique Constraints
- Check Constraints fuer Rollen, Kategorien und Statuswerte
- Pflichtfelder und Default-Werte
- Transaktionen fuer zusammenhaengende Operationen, z. B. Training-Plan mit Tagen und Uebungen
