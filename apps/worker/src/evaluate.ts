import { GeminiJsonModel } from './gemini.ts';
import { selectStories, type SelectionCandidate } from './selection.ts';

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) throw new Error('GEMINI_API_KEY is required');

const candidates: SelectionCandidate[] = [
  {
    id: 'ai-product-layer', title: 'AI competition moves above the model layer',
    summary: 'Primary evidence and independent reporting point to competition shifting toward memory, distribution, and workflow ownership.',
    topic: 'ai-products', geography: 'us', sourceCount: 2, sourceTypes: ['primary', 'reporting'], recentlyCovered: false,
  },
  {
    id: 'consumer-ai-habits', title: 'Consumer AI becomes a habit contest',
    summary: 'Usage patterns in India point toward persistent assistants rather than occasional queries.',
    topic: 'consumer-tech', geography: 'india', sourceCount: 2, sourceTypes: ['reporting'], recentlyCovered: false,
  },
  {
    id: 'minor-settings-update', title: 'Enterprise tool refreshes its settings page',
    summary: 'A small visual update does not alter capabilities, pricing, distribution, or user behavior.',
    topic: 'enterprise-software', geography: 'us', sourceCount: 1, sourceTypes: ['primary'], recentlyCovered: false,
  },
];

let usage: unknown;
const model = new GeminiJsonModel(apiKey, process.env.GEMINI_MODEL, fetch, value => { usage = value; });
const result = await selectStories(model, candidates);
console.log(JSON.stringify({ model: process.env.GEMINI_MODEL ?? 'gemini-3-flash-preview', usage, result }, null, 2));
