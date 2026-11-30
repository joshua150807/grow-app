-- Supabase-API (PostgREST) sichtbar machen für recommendation_ratings.
--
-- Ursache: PostgREST nimmt nur Tabellen in seinen Schema-Cache auf, auf die die API-Rollen
-- (anon/authenticated) überhaupt Rechte haben. Die Ausgangsmigration hat beiden Rollen alle Rechte
-- entzogen, dadurch fand das Backend (supabase-js mit service_role) die Tabelle nicht (PGRST205).
--
-- Sicherheit: Es wird nur SELECT vergeben. RLS bleibt aktiv und es gibt bewusst KEINE Policy,
-- daher sehen anon/authenticated weiterhin keine einzige Zeile. Schreiben bleibt ausschließlich
-- dem Backend (service_role) vorbehalten.

GRANT SELECT ON TABLE public.recommendation_ratings TO anon, authenticated;

-- Die Aggregat-Funktion wird seit der Umstellung auf direkte Tabellenabfragen nicht mehr genutzt.
-- Ein EXECUTE-Grant an Clients wäre unsicher (sie liefert Aggregate aller Nutzer), daher entfernen.
DROP FUNCTION IF EXISTS public.get_recommendation_rating_summary(uuid);

NOTIFY pgrst, 'reload schema';
