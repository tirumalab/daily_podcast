import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { migrate, openDatabase } from '@daily-dispatch/db';
import { assembleEpisode, clusterAndRank, ingestFixtures, type FixtureStory } from '../src/pipeline.ts';

const here = dirname(fileURLToPath(import.meta.url));
const stories = JSON.parse(readFileSync(resolve(here, '../fixtures/stories.json'), 'utf8')) as FixtureStory[];

function setup() {
  const db = openDatabase(); migrate(db);
  const sources = [...new Set(stories.map(s => s.sourceId))];
  for (const id of sources) db.prepare(`INSERT INTO sources (id, name, domain, source_type, approval_status) VALUES (?, ?, ?, 'reporting', 'approved')`)
    .run(id, id, `${id}.example`);
  return db;
}

test('pipeline excludes rumors, penalizes promotion, and ranks deterministically', () => {
  const run = () => {
    const db = setup(); ingestFixtures(db, stories, '2026-07-16T14:00:00.000Z');
    return clusterAndRank(db, stories, '2026-07-16T14:00:00.000Z');
  };
  const first = run(); const second = run();
  assert.deepEqual(first, second);
  assert.equal(first.find(item => item.id === 'cluster-unverified-launch')?.rejected, 'rumor_or_unverified');
  assert.equal(first.find(item => item.id === 'cluster-minor-feature')?.rejected, 'below_editorial_threshold');
  assert.equal(first[0].id, 'cluster-ai-product-layer');
});

test('re-ingestion is idempotent and assembly produces ordered segments', () => {
  const db = setup();
  ingestFixtures(db, stories, '2026-07-16T14:00:00.000Z');
  ingestFixtures(db, stories, '2026-07-16T14:00:00.000Z');
  assert.equal(db.prepare('SELECT count(*) AS count FROM source_items').get()!.count, stories.length);
  clusterAndRank(db, stories, '2026-07-16T14:00:00.000Z');
  assert.equal(assembleEpisode(db, '2026-07-16T14:30:00.000Z').status, 'published');
  const positions = db.prepare('SELECT position FROM episode_segments ORDER BY position').all().map(row => row.position);
  assert.deepEqual(positions, [0, 1]);
});
