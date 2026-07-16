import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSelectionPrompt, selectStories, type JsonModel, type SelectionCandidate } from '../src/selection.ts';

const candidates: SelectionCandidate[] = [
  { id: 'product-layer', title: 'AI competition moves above the model layer', summary: 'Two independent sources describe a shift toward workflow ownership.', topic: 'ai-products', geography: 'us', sourceCount: 2, sourceTypes: ['primary', 'reporting'], recentlyCovered: false },
  { id: 'consumer-habits', title: 'Consumer AI becomes a habit contest', summary: 'Usage patterns point toward persistent assistants.', topic: 'consumer-tech', geography: 'india', sourceCount: 2, sourceTypes: ['reporting'], recentlyCovered: false },
];

test('prompt contains editorial constraints and candidate data', () => {
  const prompt = buildSelectionPrompt(candidates);
  assert.match(prompt, /Prefer fewer stories over filler/);
  assert.match(prompt, /product-layer/);
});

test('structured model output is accepted', async () => {
  const model: JsonModel = { generate: async () => ({
    connectiveIdea: 'AI power is moving into products.',
    decisions: [
      { id: 'product-layer', decision: 'lead', importance: 4, relevance: 4, materiallyNew: true, rationale: 'Changes AI product competition.' },
      { id: 'consumer-habits', decision: 'secondary', importance: 3, relevance: 4, materiallyNew: true, rationale: 'Shows how assistants form habits.' },
    ],
  }) };
  assert.equal((await selectStories(model, candidates)).decisions[0].decision, 'lead');
});

test('invalid output fails closed', async () => {
  const model: JsonModel = { generate: async () => ({
    connectiveIdea: 'Invented edition',
    decisions: [{ id: 'unknown-story', decision: 'lead', importance: 4, relevance: 4, materiallyNew: true, rationale: 'Trending.' }],
  }) };
  await assert.rejects(() => selectStories(model, candidates), /invalid candidate/);
});
