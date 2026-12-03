# Spielt die vier Tool-Order-Migrationen in die Supabase-Datenbank ein (siehe docs/tool-order/README.md).
#
# Aufruf im Repo-Ordner:
#   $env:DATABASE_URL = "postgresql://USER:PASSWORT@HOST:5432/postgres"
#   powershell -ExecutionPolicy Bypass -File docs\tool-order\apply-migrations.ps1
#
# Bricht ab, bevor etwas geaendert wird, wenn psql/pg_dump fehlen, die Adresse falsch aussieht,
# die Verbindung scheitert, Teile schon existieren oder das Backup scheitert.
# Jede Migration laeuft in einer eigenen Transaktion; bei einem Fehler wird diese Datei komplett
# zurueckgerollt und das Skript stoppt.

$ErrorActionPreference = 'Continue'
$env:PGCLIENTENCODING = 'UTF8'

function Stop-WithError([string]$message) {
  Write-Host $message -ForegroundColor Red
  exit 1
}

foreach ($tool in 'psql', 'pg_dump') {
  if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
    Stop-WithError "$tool wurde nicht gefunden. PostgreSQL 'Command Line Tools' installieren und den bin-Ordner (z. B. C:\Program Files\PostgreSQL\17\bin) zum PATH hinzufuegen, dann PowerShell neu oeffnen."
  }
}

$url = $env:DATABASE_URL
if ([string]::IsNullOrWhiteSpace($url)) {
  Stop-WithError 'DATABASE_URL ist nicht gesetzt.'
}
if ($url -notmatch '^postgres(ql)?://' -or ([regex]::Matches($url, '://')).Count -ne 1) {
  Stop-WithError 'DATABASE_URL sieht falsch aus: Sie muss genau einmal mit "postgresql://" beginnen.'
}

$repoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
Set-Location $repoRoot

$files = @(
  '20261206120000_add_tool_reordering_foundation',
  '20261206130000_add_tool_reorder_functions',
  '20261206140000_reset_sort_position_on_state_change',
  '20261206150000_add_habit_collection_reorder'
)
foreach ($file in $files) {
  if (-not (Test-Path "supabase/migrations/$file.sql")) {
    Stop-WithError "supabase/migrations/$file.sql fehlt. Ist der richtige Branch ausgecheckt (git pull)?"
  }
}

# Zaehlt die neuen Teile: 3 Spalten + 1 Tabelle + 1 Funktion. Vorher 0, nachher 5.
$check = "select (select count(*) from information_schema.columns where table_schema='public' and column_name='sort_position') + (to_regclass('public.habit_top_level_order') is not null)::int + (to_regprocedure('public.reorder_open_todos(uuid,uuid[])') is not null)::int;"

$before = "$(psql $url -X -tA -c $check)".Trim()
if ($LASTEXITCODE -ne 0) { Stop-WithError 'Keine Verbindung zur Datenbank (Adresse/Passwort pruefen).' }
if ($before -ne '0') { Stop-WithError "Es existieren schon Teile ($before von 5). Nichts geaendert, bitte melden." }
Write-Host 'Verbindung ok, noch nichts angelegt.' -ForegroundColor Green

$backup = "backup-tool-order-$(Get-Date -Format 'yyyyMMdd-HHmmss').dump"
pg_dump $url -t public.todos -t public.goals -t public.affirmations -Fc -f $backup
if ($LASTEXITCODE -ne 0 -or -not (Test-Path $backup) -or (Get-Item $backup).Length -eq 0) {
  Stop-WithError 'Backup fehlgeschlagen (pg_dump zu alt? PostgreSQL 17 installieren). Nichts geaendert.'
}
Write-Host "Backup gespeichert: $repoRoot\$backup" -ForegroundColor Green

foreach ($file in $files) {
  psql $url -X -q -v ON_ERROR_STOP=1 --single-transaction -f "supabase/migrations/$file.sql"
  if ($LASTEXITCODE -ne 0) {
    Stop-WithError "Fehler bei $file. Diese Datei wurde komplett zurueckgerollt; vorherige Dateien sind angelegt. Bitte melden."
  }
  Write-Host "OK: $file" -ForegroundColor Green
}

$after = "$(psql $url -X -tA -c $check)".Trim()
if ($after -eq '5') {
  Write-Host 'Fertig: alles angelegt (5 von 5).' -ForegroundColor Green
} else {
  Stop-WithError "Unerwartetes Ergebnis nach der Migration: $after von 5. Bitte melden."
}
