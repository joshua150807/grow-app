-- Videos nicht mehr pauschal für alle lesbar machen.
--
-- Vorher: Policy "Anyone can read videos" (SELECT, using true). Jeder mit dem öffentlichen
-- Publishable Key, auch ohne Login, konnte alle Videos inkl. inaktiver (is_active = false) samt
-- video_url lesen. Mit Video-Upload V1 wären das ungeprüfte oder abgelehnte Creator-Videos.
--
-- Nachher:
-- - anon/authenticated lesen nur aktive Videos (Feed, gespeicherte Videos filtern ohnehin darauf).
-- - Admin/CEO lesen alle Videos (CEO-Dashboard, Vorschau per resolveAdminVideoUrl).
-- Schreibrechte, Grants und andere Tabellen bleiben unverändert.

DROP POLICY IF EXISTS "Anyone can read videos" ON public.videos;

DROP POLICY IF EXISTS "Active videos are readable" ON public.videos;
CREATE POLICY "Active videos are readable"
ON public.videos
FOR SELECT
TO anon, authenticated
USING (is_active = true);

DROP POLICY IF EXISTS "Admins can read all videos" ON public.videos;
CREATE POLICY "Admins can read all videos"
ON public.videos
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.role IN ('admin', 'ceo')
  )
);
