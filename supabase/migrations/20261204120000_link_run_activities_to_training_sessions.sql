-- Lauf-Tool V1, Ticket 4: importierten Lauf einer geplanten Lauf-Einheit zuordnen.
-- Die Zuordnung erzeugt im Backend eine normale Laufeinheit in public.training_sessions
-- (wie die manuelle Eingabe) und merkt sich hier, welche Einheit zu welchem Lauf gehört.
--
-- Die Training-Tabellen sind älter als dieses Migrations-Verzeichnis. Damit diese Migration
-- unabhängig davon funktioniert, ob training_sessions.id uuid oder bigint ist, wird der Typ
-- der neuen Spalte aus der bestehenden Tabelle gelesen. Bestehende Tabellen werden nicht verändert.

DO $$
DECLARE
  session_id_type text;
BEGIN
  SELECT format_type(attribute.atttypid, attribute.atttypmod)
    INTO session_id_type
    FROM pg_attribute AS attribute
   WHERE attribute.attrelid = 'public.training_sessions'::regclass
     AND attribute.attname = 'id'
     AND NOT attribute.attisdropped;

  IF session_id_type IS NULL THEN
    RAISE EXCEPTION 'public.training_sessions.id not found';
  END IF;

  EXECUTE format(
    'ALTER TABLE public.run_activities
       ADD COLUMN training_session_id %s
       REFERENCES public.training_sessions(id) ON DELETE SET NULL',
    session_id_type
  );
END
$$;

-- Ein Lauf zählt für höchstens eine Einheit, eine Einheit hat höchstens einen Lauf.
CREATE UNIQUE INDEX run_activities_training_session_id_key
  ON public.run_activities (training_session_id)
  WHERE training_session_id IS NOT NULL;
