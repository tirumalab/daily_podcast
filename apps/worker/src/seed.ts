import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate, openDatabase } from '@daily-dispatch/db';
import { assembleEpisode, clusterAndRank, ingestFixtures, type FixtureStory } from './pipeline.ts';

const here = dirname(fileURLToPath(import.meta.url));
const stories = JSON.parse(readFileSync(resolve(here, '../fixtures/stories.json'), 'utf8')) as FixtureStory[];
const db = openDatabase(process.env.DATABASE_PATH ?? resolve(here, '../../../data/dispatch.db'));
migrate(db);

const sources = [
  ['source-lab', 'Research Lab', 'example.com', 'primary'],
  ['source-reporting', 'Independent Technology Desk', 'example.org', 'reporting'],
  ['source-india', 'India Technology Desk', 'example.in', 'reporting'],
  ['source-company', 'Company Newsroom', 'company.example', 'primary'],
];
for (const source of sources) db.prepare(`INSERT OR IGNORE INTO sources
  (id, name, domain, source_type, approval_status) VALUES (?, ?, ?, ?, 'approved')`).run(...source);

const now = '2026-07-16T14:00:00.000Z';
ingestFixtures(db, stories, now);
const ranking = clusterAndRank(db, stories, now);
const episode = assembleEpisode(db, '2026-07-16T14:30:00.000Z');
console.log(JSON.stringify({ ranking, episode }, null, 2));
