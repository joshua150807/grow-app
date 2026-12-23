-- Feedback importance is now picked on a 1–10 slider in the app (was four circles, 1–4).
-- Existing rows (1–4) stay valid; older app builds keep sending 1–4.
alter table public.feedback
  drop constraint if exists feedback_importance_check;

alter table public.feedback
  add constraint feedback_importance_check
    check (importance between 1 and 10);
