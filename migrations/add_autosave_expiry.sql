-- Rehearse on a Neon dev branch before running against production.
--
-- Adds autosave_expiry (unix seconds, uint64 on PolicyExecutor) to users so
-- Tiplyfi can export the complete PolicyExecutor.Rule tuple to spine-keeper
-- via GET /api/autosave/rules without recomputing an unrecoverable timestamp.

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS autosave_expiry BIGINT;
