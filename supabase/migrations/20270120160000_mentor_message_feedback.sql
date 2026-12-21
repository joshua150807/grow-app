-- KI Mentor P4c: thumbs up/down on mentor replies.
--
-- Additive only: three nullable columns on the backend-only table mentor_messages.
-- Reasons are a fixed list (no free text), so the admin overview can show numbers
-- without ever exposing chat content.

ALTER TABLE public.mentor_messages
  ADD COLUMN feedback_rating smallint,
  ADD COLUMN feedback_reason text,
  ADD COLUMN feedback_at timestamptz;

ALTER TABLE public.mentor_messages
  ADD CONSTRAINT mentor_messages_feedback_rating_check CHECK (
    feedback_rating IS NULL OR (role = 'assistant' AND feedback_rating IN (-1, 1))
  ),
  ADD CONSTRAINT mentor_messages_feedback_reason_check CHECK (
    feedback_reason IS NULL OR (
      feedback_rating = -1
      AND feedback_reason IN ('wrong', 'unhelpful', 'tone', 'too_long', 'other')
    )
  );

-- Admin overview (P4d) counts ratings per day.
CREATE INDEX mentor_messages_feedback_at_idx
  ON public.mentor_messages (feedback_at)
  WHERE feedback_rating IS NOT NULL;
