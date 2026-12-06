# Tool-Reihenfolge (Drag & Drop für Todos, Ziele, Affirmationen, Habits)

## Bausteine
- **DB:** `sort_position` auf `todos`, `goals`, `affirmations`; Tabelle `habit_top_level_order`
  (Reihenfolge pro Wochentag); Trigger, die `sort_position` bei Erledigt-/Kategoriewechsel
  zurücksetzen; Reorder-Funktionen (`security definer`, `search_path = ''`, nur `service_role`).
- **API:** `GET /v1/tool-order/habits/:weekday`, `PUT /v1/tool-order/{todos,goals/:category,affirmations,habits/:weekday,habit-collections/:id}`.
  Zugriff direkt über Postgres (`getPgPool()`), nicht über PostgREST (siehe AGENTS.md).
- **App:** liest `sort_position` der bestehenden Tabellen wie bisher über Supabase, die neue
  Habit-Tabelle nur über die API. Schreiben läuft immer über die API.
- **Todos ohne Position** (nie verschoben) stehen nach Fälligkeit; die Migration belegt Todos
  bewusst nicht vor.
- **Bedienung:** Eintrag 300 ms halten → Bearbeitungsmodus: Griffe (3 × 2 Punkte) erscheinen, die
  Karten werden etwas breiter, der gehaltene Eintrag klebt am Finger und lässt sich verschieben.
  Der Modus bleibt nach dem Loslassen offen; einmal kurz auf einen Eintrag tippen schließt ihn,
  ohne ihn abzuhaken oder zu öffnen. Verlassen des Screens schließt ihn auch. Alle Listen nutzen
  dafür `ReorderableToolScrollView` (auf `react-native-reorderable-list`).

## Reihenfolge beim Ausrollen
1. Migrationen in die Prod-DB einspielen (unten).
2. API deployen (für den Community-Test: `grow-api-community-test`).
3. Erst dann ein OTA-Update auf den passenden Kanal.

Alte App-Versionen funktionieren mit den Migrationen weiter: Die Spalten sind nullable, die
Trigger setzen nur `sort_position`.

## Migrationen einspielen (Prod)
Nichts wird gelöscht oder umbenannt. Neu sind nullable Spalten, Indizes, Checks, Trigger, eine
Tabelle und Funktionen; bestehende Daten ändert nur ein einmaliges `UPDATE`, das `goals` und
`affirmations` eine Startreihenfolge gibt.

Kein normales `supabase db push`: Das Prod-Journal hat Abweichungen (siehe
`docs/training-v2-internal-release.md`), ein Push würde auch fremde Migrationen anfassen.
Stattdessen eine der beiden Varianten:

**Supabase SQL Editor (ohne Installation):** Den gesamten Inhalt von
`docs/tool-order/sql-editor-apply.sql` einfügen und einmal ausführen. Die Datei enthält die vier
Migrationen unverändert (ein Test prüft das), prüft vorher, dass nichts davon existiert, und läuft
in einer Transaktion: alles oder nichts. Erfolg: `Fertig: Tool-Reihenfolge angelegt (6 von 6)`.

**psql:** die vier Dateien einzeln, jeweils in einer Transaktion. Unter Windows erledigt das
`docs/tool-order/apply-migrations.ps1` inklusive Vorab-Prüfung, Backup der betroffenen Tabellen und
Kontrolle (braucht `psql`/`pg_dump`, PostgreSQL 17 „Command Line Tools“):

```powershell
$env:DATABASE_URL = "postgresql://USER:PASSWORT@HOST:5432/postgres"
powershell -ExecutionPolicy Bypass -File docs\tool-order\apply-migrations.ps1
```

Ohne Windows dasselbe von Hand:

```bash
for f in 20261206120000_add_tool_reordering_foundation \
         20261206130000_add_tool_reorder_functions \
         20261206140000_reset_sort_position_on_state_change \
         20261206150000_add_habit_collection_reorder; do
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 --single-transaction -f "supabase/migrations/$f.sql" || break
done
```

Vorher prüfen, dass noch nichts davon da ist (alles `0`/leer):

```sql
select
  (select count(*) from information_schema.columns
    where table_schema = 'public' and column_name = 'sort_position') as spalten,
  to_regclass('public.habit_top_level_order') as habit_tabelle,
  to_regprocedure('public.reorder_open_todos(uuid,uuid[])') as funktion;
```

Kontrolle danach: `spalten = 3`, `habit_tabelle` und `funktion` gesetzt.

## Notfall-Rückbau
`docs/tool-order/rollback_tool_order.sql` (in `begin; … commit;`) entfernt alles Neue wieder.
Daten der Tools bleiben, nur die gespeicherte Reihenfolge geht verloren. Lokal getestet:
Einspielen → Rückbau → erneut Einspielen.
