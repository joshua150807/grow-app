# Repairs the production migration journal (docs/migration-journal-repair.md).
# Run from the repo root on branch claude/ki-mentor-grow-planning-1v4cp9 with the Supabase CLI linked to
# the production project. Needs no secrets in this file: the CLI asks for the database password.
#
#   .\scripts\release\repair-migration-journal.ps1            # steps 2-4: backup, repair, check
#   .\scripts\release\repair-migration-journal.ps1 -ApplyNew  # step 5 as well: apply the 10 new migrations
param([switch]$ApplyNew)
$ErrorActionPreference = 'Stop'

$expectedRef = 'wuilllpzdnnalavqkopx'
$versions = @('20261129120000','20261130090000','20261130120000','20261201120000','20261202120000','20261203120000','20261203120001','20261203120002','20261204120000','20261204120001','20261205120000','20261206120000','20261206130000','20261206140000','20261206150000','20261207120000','20261207120001','20261207130000','20261208120000','20261208125000','20261208130000','20261209120000','20261210120000','20261211120000','20261212120000','20261213120000','20261214120000','20261215120000','20261216120000','20261217120000','20261217130000','20261217140000','20261218120000','20261218120001','20261218120002','20261219120000','20261219120001','20261220120000','20261220130000','20261221120000','20261222120000','20261223120000','20261224120000','20261225120000','20261226120000','20261227120000','20261228120000','20261229120000','20261230120000','20261231120000','20270101120000','20270103120000','20270104120000','20270105120000','20270105120001')

function Step($text) { Write-Host "`n== $text" -ForegroundColor Cyan }
function Run([string[]]$cliArgs) {
  & supabase @cliArgs
  if ($LASTEXITCODE -ne 0) { throw "supabase $($cliArgs -join ' ') failed (exit $LASTEXITCODE)" }
}

Step 'Checks'
$branch = (git rev-parse --abbrev-ref HEAD).Trim()
if ($branch -ne 'claude/ki-mentor-grow-planning-1v4cp9') { throw "Wrong branch: $branch" }
$ref = (Get-Content 'supabase/.temp/project-ref' -ErrorAction SilentlyContinue)
if ($ref -ne $expectedRef) { throw "Supabase CLI is not linked to $expectedRef (found: $ref). Run: supabase link --project-ref $expectedRef" }
$dupes = Get-ChildItem supabase/migrations -Filter *.sql | ForEach-Object { $_.Name.Substring(0, 14) } | Group-Object | Where-Object Count -gt 1
if ($dupes) { throw "Duplicate migration versions: $($dupes.Name -join ', ')" }
if ($versions.Count -ne 55) { throw "Expected 55 versions, got $($versions.Count)" }
foreach ($v in $versions) {
  if (-not (Get-ChildItem supabase/migrations -Filter "${v}_*.sql")) { throw "No file for version $v" }
}

Step '2. Backup (supabase db dump)'
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$dir = Join-Path $HOME "grow-backups\$stamp"
New-Item -ItemType Directory -Force -Path $dir | Out-Null
Run @('db', 'dump', '--linked', '--role-only', '-f', (Join-Path $dir 'roles.sql'))
Run @('db', 'dump', '--linked', '-f', (Join-Path $dir 'schema.sql'))
Run @('db', 'dump', '--linked', '--data-only', '--use-copy', '-f', (Join-Path $dir 'data.sql'))
foreach ($f in 'roles.sql', 'schema.sql', 'data.sql') {
  if ((Get-Item (Join-Path $dir $f)).Length -eq 0) { throw "Backup file $f is empty" }
}
Write-Host "Backup in $dir" -ForegroundColor Green

Step '3. Mark the 55 migrations as applied (journal only, no schema change)'
Run (@('migration', 'repair', '--linked', '--status', 'applied') + $versions)

Step '4. Check'
Run @('migration', 'list', '--linked')
Write-Host 'Dry run: must list ONLY the 10 new migrations (20270106..., 20270120...).' -ForegroundColor Yellow
Run @('db', 'push', '--linked', '--dry-run')

if ($ApplyNew) {
  Step '5. Apply the 10 new migrations'
  $answer = Read-Host 'Dry run showed only the 10 new migrations? Type JA to apply'
  if ($answer -ne 'JA') { Write-Host 'Stopped before step 5.'; exit 0 }
  Run @('db', 'push', '--linked')
  Run @('migration', 'list', '--linked')
}
Write-Host "`nDone." -ForegroundColor Green
