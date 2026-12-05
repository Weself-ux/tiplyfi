-- Rehearse on a Neon dev branch before running against production.
--
-- T1 (Pre-Intent Auto-Save): lets brand-new $0 creators save a target
-- auto-save percentage (10–50%) as "Pending first tip" with zero gas cost.
-- Cleared automatically once the creator confirms their on-chain rule after
-- Tip #1 arrives with Arc gas.

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS autosave_intent_pct SMALLINT
  CHECK (autosave_intent_pct IS NULL OR (autosave_intent_pct BETWEEN 10 AND 50));
