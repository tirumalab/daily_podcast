import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { migrate, openDatabase } from '@daily-dispatch/db';
import { parseFeed, persistFeedItems, type FeedSource } from '../src/rss.ts';

const xml = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../fixtures/feed.xml'), 'utf8');
const source: FeedSource = { id: 'desk', name: 'Technology Desk', domain: 'news.example', feedUrl: 'https://news.example/feed', sourceType: 'reporting' };

test('RSS parsing and persistence are deterministic', () => {
  const items = parseFeed(xml);
  assert.equal(items.length, 2);
  const db = openDatabase(); migrate(db);
  persistFeedItems(db, source, items, '2026-07-16T06:00:00.000Z');
  persistFeedItems(db, source, items, '2026-07-16T06:00:00.000Z');
  assert.equal(db.prepare('SELECT count(*) AS count FROM source_items').get()!.count, 2);
  assert.equal(db.prepare('SELECT canonical_url AS url FROM source_items WHERE id = ?').get('desk:story-1')!.url, 'https://news.example/story-1');
});
