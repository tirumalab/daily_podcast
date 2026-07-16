PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS sources (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  domain TEXT NOT NULL UNIQUE,
  source_type TEXT NOT NULL CHECK (source_type IN ('primary', 'reporting', 'analysis')),
  approval_status TEXT NOT NULL CHECK (approval_status IN ('approved', 'blocked')),
  policy_notes TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS source_items (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES sources(id),
  canonical_url TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  published_at TEXT NOT NULL,
  retrieved_at TEXT NOT NULL,
  content_hash TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS story_clusters (
  id TEXT PRIMARY KEY,
  canonical_title TEXT NOT NULL,
  summary TEXT NOT NULL,
  topic TEXT NOT NULL,
  geography TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('candidate', 'selected', 'rejected', 'covered')),
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS cluster_items (
  cluster_id TEXT NOT NULL REFERENCES story_clusters(id) ON DELETE CASCADE,
  source_item_id TEXT NOT NULL REFERENCES source_items(id) ON DELETE CASCADE,
  PRIMARY KEY (cluster_id, source_item_id)
);

CREATE TABLE IF NOT EXISTS story_scores (
  cluster_id TEXT PRIMARY KEY REFERENCES story_clusters(id) ON DELETE CASCADE,
  relevance REAL NOT NULL,
  importance REAL NOT NULL,
  novelty REAL NOT NULL,
  evidence_quality REAL NOT NULL,
  narrative_value REAL NOT NULL,
  speculation_penalty REAL NOT NULL,
  repetition_penalty REAL NOT NULL,
  total REAL NOT NULL,
  rationale TEXT NOT NULL,
  scored_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS episodes (
  id TEXT PRIMARY KEY,
  episode_type TEXT NOT NULL,
  local_date TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('scheduled', 'draft', 'published', 'skipped', 'failed', 'quarantined')),
  title TEXT NOT NULL,
  editor_note TEXT NOT NULL,
  duration_seconds INTEGER NOT NULL DEFAULT 0,
  published_at TEXT,
  UNIQUE (episode_type, local_date)
);

CREATE TABLE IF NOT EXISTS episode_segments (
  id TEXT PRIMARY KEY,
  episode_id TEXT NOT NULL REFERENCES episodes(id) ON DELETE CASCADE,
  cluster_id TEXT REFERENCES story_clusters(id),
  position INTEGER NOT NULL,
  eyebrow TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  why_it_matters TEXT NOT NULL,
  start_seconds INTEGER NOT NULL,
  duration_seconds INTEGER NOT NULL,
  UNIQUE (episode_id, position)
);

CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  job_type TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('pending', 'leased', 'succeeded', 'retry_wait', 'failed')),
  attempt_count INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  available_at TEXT NOT NULL,
  leased_by TEXT,
  lease_until TEXT,
  input_json TEXT NOT NULL DEFAULT '{}',
  output_json TEXT,
  last_error TEXT,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS jobs_claimable ON jobs(state, available_at);
