import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate, openDatabase } from '@daily-dispatch/db';
import { GeminiJsonModel } from './gemini.ts';
import { researchSelectedStories } from './research.ts';
import { generateScript, scriptJsonSchema } from './script.ts';

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) throw new Error('GEMINI_API_KEY is required');
const db = openDatabase(process.env.DATABASE_PATH ?? resolve(dirname(fileURLToPath(import.meta.url)), '../../../data/dispatch.db'));
migrate(db);
const episode = db.prepare("SELECT id FROM episodes WHERE status = 'draft' ORDER BY local_date DESC LIMIT 1").get() as { id: string } | undefined;
if (!episode) throw new Error('No draft episode is ready for scripting');
const research = await researchSelectedStories(db);
let usage: unknown;
const model = new GeminiJsonModel(apiKey, process.env.GEMINI_MODEL, fetch, value => { usage = value; }, scriptJsonSchema, 60_000);
const script = await generateScript(db, episode.id, model);
console.log(JSON.stringify({ research, usage, script }, null, 2));
