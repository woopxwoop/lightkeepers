-- The last imports a roster row took: [{ "id", "at" }], newest last. An import
-- that is sent again is recognised by its id, so it can't replace weapons,
-- artifacts or materials saved since (ADR-0044). Null: none noted yet.

ALTER TABLE public.user_rosters
  ADD COLUMN IF NOT EXISTS saved_imports jsonb;
