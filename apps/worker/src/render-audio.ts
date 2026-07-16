import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate, openDatabase } from '@daily-dispatch/db';
import { GeminiSpeech, pcmToWav } from './tts.ts';

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) throw new Error('GEMINI_API_KEY is required');
const db = openDatabase(process.env.DATABASE_PATH ?? resolve(dirname(fileURLToPath(import.meta.url)), '../../../data/dispatch.db'));
migrate(db);
const episode = db.prepare(`SELECT e.id, group_concat(es.script_text, '\n\n') AS script FROM episodes e
  JOIN episode_segments es ON es.episode_id = e.id WHERE e.status = 'draft' AND e.script_verification_status = 'provenance_verified'
  GROUP BY e.id ORDER BY e.local_date DESC LIMIT 1`).get() as { id: string; script: string } | undefined;
if (!episode?.script) throw new Error('No provenance-verified script is ready for audio');
const speech = new GeminiSpeech(apiKey, process.env.GEMINI_TTS_MODEL, process.env.GEMINI_TTS_VOICE);
const audio = await speech.synthesize(episode.script);
const output = process.env.AUDIO_OUTPUT ?? resolve(dirname(fileURLToPath(import.meta.url)), '../../../media/episode.wav');
writeFileSync(output, pcmToWav(audio.pcm));
console.log(JSON.stringify({ episodeId: episode.id, output, bytes: audio.pcm.length + 44, mimeType: audio.mimeType, usage: audio.usage }, null, 2));
