import assert from 'node:assert/strict';
import test from 'node:test';
import { buildScriptPrompt, validateScript } from '../src/script.ts';

test('script prompt demands a story without audience labels', () => {
  const prompt = buildScriptPrompt({ segments: [] });
  assert.match(prompt, /one central question or tension/);
  assert.match(prompt, /counterintuitive insight/);
  assert.match(prompt, /Never say “for an AI PM,”/);
  assert.match(prompt, /not as a list of article summaries/);
});

const clusters = new Map([['cluster-1', { clusterId: 'cluster-1', title: 'Launch', whyItMatters: 'Strategy',
  evidence: [{ id: 'source-1', title: 'Launch', publisher: 'Maker', content: 'Evidence' }] }]]);

test('script validation enforces duration and provenance', () => {
  const narration = Array.from({ length: 2000 }, (_, index) => `word${index}`).join(' ');
  const result = validateScript({ segments: [{ clusterId: 'cluster-1', blocks: [{ kind: 'fact', text: narration, sourceItemIds: ['source-1'] }] }] }, clusters);
  assert.equal(result.segments.length, 1);
  assert.throws(() => validateScript({ segments: [{ clusterId: 'cluster-1', blocks: [{ kind: 'fact', text: narration, sourceItemIds: ['invented'] }] }] }, clusters), /provenance/);
  assert.throws(() => validateScript({ segments: [{ clusterId: 'cluster-1', blocks: [{ kind: 'fact', text: 'too short', sourceItemIds: ['source-1'] }] }] }, clusters), /duration/);
});
