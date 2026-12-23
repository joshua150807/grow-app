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
- Noch **nicht** in Production: die 3 Monetarisierungs- und 6 Mentor-Migrationen (`20270106…`, `20270120…`).

## Risiko

`supabase db push` würde alle 55 erneut einspielen und an bereits vorhandenen Objekten scheitern oder sie
überschreiben. Die doppelten Nummern lassen sich außerdem nicht sauber eintragen.

## Plan (nur mit Freigabe, vorher Backup)

1. Duplikate im Repo umbenennen, jeweils die zweite Datei einer Nummer auf `…120001` usw. Gefahrlos, weil keine
   davon im Journal steht. Danach alle Test-Setups anpassen, die die Dateinamen laden.
2. Backup ziehen.
3. `supabase migration repair --status applied <version>` für alle 55 Versionen (nach dem Umbenennen).
4. `supabase migration list` muss lokal und remote deckungsgleich sein, `supabase db push --dry-run` darf dann
   nur noch Monetarisierung und Mentor zeigen.
5. Erst danach die 9 neuen Migrationen per `supabase db push` einspielen, wenn sie freigegeben sind.
