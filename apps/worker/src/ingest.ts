import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate, openDatabase } from '@daily-dispatch/db';
import { fetchFeed, persistFeedItems, type FeedSource } from './rss.ts';

const here = dirname(fileURLToPath(import.meta.url));
const sources = JSON.parse(readFileSync(resolve(here, '../fixtures/sources.json'), 'utf8')) as FeedSource[];
const db = openDatabase(process.env.DATABASE_PATH ?? resolve(here, '../../../data/dispatch.db'));
migrate(db);

const outcomes = await Promise.all(sources.map(async source => {
  try {
    const items = await fetchFeed(source);
    persistFeedItems(db, source, items);
    return { source: source.id, status: 'ok', items: items.length };
  } catch (error) {
    return { source: source.id, status: 'failed', error: error instanceof Error ? error.message : String(error) };
  }
}));

console.log(JSON.stringify(outcomes, null, 2));
if (outcomes.every(outcome => outcome.status === 'failed')) process.exitCode = 1;
