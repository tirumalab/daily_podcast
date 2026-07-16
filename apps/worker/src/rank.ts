import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate, openDatabase } from '@daily-dispatch/db';
import { assembleEpisodeOutline, rankEligibleStories } from './editorial.ts';
import { GeminiJsonModel } from './gemini.ts';

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) throw new Error('GEMINI_API_KEY is required');
const here = dirname(fileURLToPath(import.meta.url));
const db = openDatabase(process.env.DATABASE_PATH ?? resolve(here, '../../../data/dispatch.db'));
migrate(db);
let usage: unknown;
const model = new GeminiJsonModel(apiKey, process.env.GEMINI_MODEL, fetch, value => { usage = value; });
const outcome = await rankEligibleStories(db, model);
const outline = outcome.result ? assembleEpisodeOutline(db, outcome.result) : null;
console.log(JSON.stringify({ usage, ...outcome, outline }, null, 2));
