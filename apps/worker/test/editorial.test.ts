import assert from 'node:assert/strict';
import test from 'node:test';
import { migrate, openDatabase } from '@daily-dispatch/db';
import { eligibleCandidates, rankEligibleStories } from '../src/editorial.ts';
import { persistFeedItems, type FeedSource } from '../src/rss.ts';
import type { JsonModel } from '../src/selection.ts';

const primary: FeedSource = { id: 'maker', name: 'Maker', domain: 'maker.example', feedUrl: '', sourceType: 'primary' };
const reporting: FeedSource = { id: 'desk', name: 'Desk', domain: 'desk.example', feedUrl: '', sourceType: 'reporting' };
const item = (id: string, publishedAt: string) => ({ id, title: `Gemini agent update ${id}`, url: `https://example.com/${id}`,
  summary: 'A detailed product announcement with enough factual context for editorial assessment.', publishedAt });

test('eligibility fails closed to recent approved primary sources', () => {
  const db = openDatabase(); migrate(db);
  persistFeedItems(db, primary, [item('fresh', '2026-07-16T05:00:00.000Z'), item('old', '2026-07-12T05:00:00.000Z')]);
  persistFeedItems(db, reporting, [item('report', '2026-07-16T05:00:00.000Z')]);
  assert.deepEqual(eligibleCandidates(db, new Date('2026-07-16T06:00:00.000Z')).map(value => value.id), ['maker:fresh']);
});

test('model decisions are persisted with an audit rationale', async () => {
  const db = openDatabase(); migrate(db);
  persistFeedItems(db, primary, [item('fresh', '2026-07-16T05:00:00.000Z')]);
  const model: JsonModel = { generate: async () => ({ connectiveIdea: 'Agents are becoming products.', decisions: [{
    id: 'maker:fresh', decision: 'lead', importance: 4, relevance: 4, materiallyNew: true, rationale: 'A meaningful product change.',
  }] }) };
  const outcome = await rankEligibleStories(db, model, new Date('2026-07-16T06:00:00.000Z'));
  assert.equal(outcome.selected, 1);
  const row = db.prepare('SELECT status FROM story_clusters').get() as { status: string };
  assert.equal(row.status, 'selected');
  assert.match(String(db.prepare('SELECT rationale FROM story_scores').get()!.rationale), /Agents are becoming products/);
});
