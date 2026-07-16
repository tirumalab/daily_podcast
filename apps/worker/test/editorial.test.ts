import assert from 'node:assert/strict';
import test from 'node:test';
import { migrate, openDatabase } from '@daily-dispatch/db';
import { assembleEpisodeOutline, eligibleCandidates, rankEligibleStories } from '../src/editorial.ts';
import { persistFeedItems, type FeedSource } from '../src/rss.ts';
import type { JsonModel } from '../src/selection.ts';

const primary: FeedSource = { id: 'maker', name: 'Maker', domain: 'maker.example', feedUrl: '', sourceType: 'primary' };
const reporting: FeedSource = { id: 'desk', name: 'Desk', domain: 'desk.example', feedUrl: '', sourceType: 'reporting' };
const reportingTwo: FeedSource = { id: 'wire', name: 'Wire', domain: 'wire.example', feedUrl: '', sourceType: 'reporting' };
const item = (id: string, publishedAt: string, title = `Gemini agent update ${id}`) => ({ id, title, url: `https://example.com/${id}`,
  summary: 'A detailed product announcement with enough factual context for editorial assessment.', publishedAt });

test('eligibility admits recent primary evidence but not one uncorroborated report', () => {
  const db = openDatabase(); migrate(db);
  persistFeedItems(db, primary, [item('fresh', '2026-07-16T05:00:00.000Z'), item('old', '2026-07-12T05:00:00.000Z')]);
  persistFeedItems(db, reporting, [item('report', '2026-07-16T05:00:00.000Z', 'Unconfirmed startup financing report')]);
  const candidates = eligibleCandidates(db, new Date('2026-07-16T06:00:00.000Z'));
  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].title, 'Gemini agent update fresh');
});

test('similar reports from two publishers form one eligible cluster', () => {
  const db = openDatabase(); migrate(db);
  persistFeedItems(db, reporting, [{ ...item('one', '2026-07-16T04:00:00.000Z', 'OpenAI launches new memory feature'), url: 'https://desk.example/one' }]);
  persistFeedItems(db, reportingTwo, [{ ...item('two', '2026-07-16T05:00:00.000Z', 'OpenAI rolls out new memory feature'), url: 'https://wire.example/two' }]);
  const candidates = eligibleCandidates(db, new Date('2026-07-16T06:00:00.000Z'));
  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].sourceCount, 2);
  assert.deepEqual(candidates[0].sourceTypes, ['reporting']);
});

test('model decisions become a persisted draft outline with an audit rationale', async () => {
  const db = openDatabase(); migrate(db);
  persistFeedItems(db, primary, [item('fresh', '2026-07-16T05:00:00.000Z')]);
  const candidateId = eligibleCandidates(db, new Date('2026-07-16T06:00:00.000Z'))[0].id;
  const model: JsonModel = { generate: async () => ({ connectiveIdea: 'Agents are becoming products.', decisions: [{
    id: candidateId, decision: 'lead', importance: 4, relevance: 4, materiallyNew: true, rationale: 'A meaningful product change.',
  }] }) };
  const outcome = await rankEligibleStories(db, model, new Date('2026-07-16T06:00:00.000Z'));
  assert.equal(outcome.selected, 1);
  const row = db.prepare('SELECT status FROM story_clusters').get() as { status: string };
  assert.equal(row.status, 'selected');
  assert.match(String(db.prepare('SELECT rationale FROM story_scores').get()!.rationale), /Agents are becoming products/);
  const outline = assembleEpisodeOutline(db, outcome.result!, new Date('2026-07-16T06:00:00.000Z'));
  assert.equal(outline.status, 'draft');
  const episode = db.prepare('SELECT status, duration_seconds FROM episodes').get()!;
  assert.equal(episode.status, 'draft');
  assert.equal(episode.duration_seconds, 900);
});

test('low-importance signals cannot pad an episode', async () => {
  const db = openDatabase(); migrate(db);
  persistFeedItems(db, primary, [item('small', '2026-07-16T05:00:00.000Z')]);
  const candidateId = eligibleCandidates(db, new Date('2026-07-16T06:00:00.000Z'))[0].id;
  const model: JsonModel = { generate: async () => ({ connectiveIdea: 'A weak signal.', decisions: [{
    id: candidateId, decision: 'signal', importance: 2, relevance: 3, materiallyNew: true, rationale: 'Interesting but not consequential.',
  }] }) };
  const outcome = await rankEligibleStories(db, model, new Date('2026-07-16T06:00:00.000Z'));
  assert.equal(outcome.selected, 0);
  assert.equal(assembleEpisodeOutline(db, outcome.result!).status, 'skipped');
});
