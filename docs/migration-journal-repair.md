# Migrations-Journal in Production reparieren

Stand: 23.12.2026, Prüfung nur lesend gegen das Production-Projekt (`wuilllpzdnnalavqkopx`).

## Befund

- Das Journal (`supabase_migrations.schema_migrations`) endet bei `20261126130000`.
- Auf `main` liegen **55 Migrationen** danach (`20261129120000` bis `20270105120000`). **Keine** steht im Journal,
  aber **alle sind im Schema vorhanden** (an der CLI vorbei eingespielt).
  - 13 Dateien mit doppelter Nummer: alle Objekte vorhanden.
  - Die übrigen 42: 316 von 317 Objekten vorhanden (Tabellen, Spalten, Indizes, Funktionen, Constraints, Policies,
    Trigger). Die fehlende Funktion `get_recommendation_rating_summary` wird von `20261130090000` absichtlich gelöscht.
  - Stichproben auf den neuesten Stand mehrfach ersetzter Objekte passen (`messages_kind_check` mit `gif`,
    `community_forward_message` mit GIFs, `community_send_message` mit `community_message_access`,
    `content_reports_target_type_check` mit `challenge`, Leserechte auf `recommendation_ratings`).
- Grenze der Prüfung: Bei Funktionen ist nur Existenz plus die Stichproben geprüft, nicht der komplette Quelltext.
- Noch **nicht** in Production: die 3 Monetarisierungs- und 6 Mentor-Migrationen (`20270106…`, `20270120…`) sowie
  `20270120180000_user_age_declarations` (Geburtsdatum), zusammen 10.

## Risiko

`supabase db push` würde alle 55 erneut einspielen und an bereits vorhandenen Objekten scheitern oder sie
überschreiben. Die doppelten Nummern lassen sich außerdem nicht sauber eintragen.

## Plan (nur mit Freigabe, vorher Backup)

1. **Erledigt (23.12.2026):** 7 Duplikate umbenannt (`20261203120002_community_groups`,
   `20261204120001_link_run_activities_to_training_sessions`, `20261207120001_widen_feedback_importance_range`,
   `20261218120001_feedback_admin_triage`, `20261218120002_link_run_activities_to_training_sessions_v2`,
   `20261219120001_community_scheduled_messages_client_id_text`, `20270105120001_social_profile_showcase_reposts`).
   Eigener Commit, lässt sich sauber auf `main` übertragen. **Muss auf `main` und `social-profile-dev`, bevor dort
   jemand `supabase db push` macht**, sonst kennt die CLI dort die neuen Nummern aus dem Journal nicht.
2. Backup ziehen.
3. `supabase migration repair --status applied <version>` für alle 55 Versionen (nach dem Umbenennen).
4. `supabase migration list` muss lokal und remote deckungsgleich sein, `supabase db push --dry-run` darf dann
   nur noch Monetarisierung und Mentor zeigen.
5. Erst danach die 10 neuen Migrationen per `supabase db push` einspielen, wenn sie freigegeben sind.

## Ausführen

**Entscheidung 23.12.2026:** Das Skript läuft komplett (Schritte 2–5) erst beim Merge, als Teil der Merge-Checkliste.
Bis dahin bleibt Production unverändert, und `main` sowie `social-profile-dev` müssen nichts übernehmen.

Skript `scripts/release/repair-migration-journal.ps1` (PowerShell, im Repo-Root, Branch
`claude/ki-mentor-grow-planning-1v4cp9`, CLI mit `supabase link --project-ref wuilllpzdnnalavqkopx`):

- ohne Schalter: Schritte 2–4. Prüft Branch, Projekt und Duplikate, legt das Backup unter
  `~/grow-backups/<Zeitstempel>` an (Rollen, Schema, Daten), markiert die 55 Versionen und zeigt
  `migration list` und `db push --dry-run`.
- mit `-ApplyNew`: zusätzlich Schritt 5, erst nach Eingabe von `JA`.

**Hinweis zu Schritt 5:** Sobald die 10 neuen Versionen im Journal stehen, lehnt die CLI `db push` aus jedem Branch ab,
der diese Dateien nicht hat (`main`, `social-profile-dev`, Ernährung). Solange der Mentor-Branch nicht gemergt ist,
müssen andere Branches ihre Migrationen dann auch über diesen Branch einspielen.

**Bekannte Kollision:** Das Ernährungstool (`claude/admiring-goldberg-z9bnng`) nutzt `20270106120000`, wie die
Monetarisierung. Wird beim Andocken umbenannt.
