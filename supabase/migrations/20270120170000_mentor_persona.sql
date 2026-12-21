-- KI Mentor P4e: selectable mentor style (tone only; safety and scope rules stay the same).
--
-- Additive only: one column with a default on the backend-only table mentor_settings.

ALTER TABLE public.mentor_settings
  ADD COLUMN persona text NOT NULL DEFAULT 'balanced',
  ADD CONSTRAINT mentor_settings_persona_check CHECK (persona IN ('balanced', 'direct', 'supportive'));
