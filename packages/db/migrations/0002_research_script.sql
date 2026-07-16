ALTER TABLE source_items ADD COLUMN content_text TEXT NOT NULL DEFAULT '';
ALTER TABLE source_items ADD COLUMN researched_at TEXT;
ALTER TABLE episode_segments ADD COLUMN script_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE episode_segments ADD COLUMN script_text TEXT NOT NULL DEFAULT '';
ALTER TABLE episodes ADD COLUMN script_verification_status TEXT NOT NULL DEFAULT 'pending'
  CHECK (script_verification_status IN ('pending', 'provenance_verified', 'failed'));
ALTER TABLE episodes ADD COLUMN script_generated_at TEXT;
ALTER TABLE episodes ADD COLUMN script_prompt_version TEXT;
