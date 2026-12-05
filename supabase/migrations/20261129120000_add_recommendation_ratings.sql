-- Nutzerbewertungen für kuratierte Empfehlungen (Tool "Empfehlungen").
-- Additiv: keine bestehenden Tabellen werden verändert.
-- Zugriff ausschließlich über das Backend (service_role). Clients haben keinen direkten Zugriff.

CREATE TABLE public.recommendation_ratings (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  recommendation_id text NOT NULL,
  rating smallint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT recommendation_ratings_pkey PRIMARY KEY (user_id, recommendation_id),
  CONSTRAINT recommendation_ratings_recommendation_id_check CHECK (
    recommendation_id ~ '^[a-z0-9-]{1,64}$'
  ),
  CONSTRAINT recommendation_ratings_rating_check CHECK (rating BETWEEN 1 AND 5)
);

CREATE INDEX recommendation_ratings_recommendation_idx
  ON public.recommendation_ratings (recommendation_id);

ALTER TABLE public.recommendation_ratings ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.recommendation_ratings FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.recommendation_ratings TO service_role;

-- Aggregat pro Empfehlung (Durchschnitt, Anzahl) plus eigene Bewertung des anfragenden Nutzers.
CREATE FUNCTION public.get_recommendation_rating_summary(p_user_id uuid)
RETURNS TABLE (
  recommendation_id text,
  average_rating numeric,
  rating_count bigint,
  my_rating smallint
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT
    r.recommendation_id,
    round(avg(r.rating)::numeric, 2) AS average_rating,
    count(*) AS rating_count,
    max(r.rating) FILTER (WHERE r.user_id = p_user_id) AS my_rating
  FROM public.recommendation_ratings r
  GROUP BY r.recommendation_id;
$$;

REVOKE ALL ON FUNCTION public.get_recommendation_rating_summary(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_recommendation_rating_summary(uuid) TO service_role;
