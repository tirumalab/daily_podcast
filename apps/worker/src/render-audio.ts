import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate, openDatabase } from '@daily-dispatch/db';
import { chunkScript, GeminiSpeech, pcmToWav } from './tts.ts';

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) throw new Error('GEMINI_API_KEY is required');
let episode: { id: string; script: string } | undefined;
if (process.env.SCRIPT_PATH) {
  const sections = readFileSync(process.env.SCRIPT_PATH, 'utf8').trim().split(/\n\n/);
  episode = { id: 'editorial-preview', script: sections.slice(2).join('\n\n') };
} else {
  const db = openDatabase(process.env.DATABASE_PATH ?? resolve(dirname(fileURLToPath(import.meta.url)), '../../../data/dispatch.db'));
  migrate(db);
  episode = db.prepare(`SELECT e.id, group_concat(es.script_text, '\n\n') AS script FROM episodes e
    JOIN episode_segments es ON es.episode_id = e.id WHERE e.status = 'draft' AND e.script_verification_status = 'provenance_verified'
    GROUP BY e.id ORDER BY e.local_date DESC LIMIT 1`).get() as { id: string; script: string } | undefined;
}
if (!episode?.script) throw new Error('No provenance-verified script is ready for audio');
const speech = new GeminiSpeech(apiKey, process.env.GEMINI_TTS_MODEL, process.env.GEMINI_TTS_VOICE);
const chunks = chunkScript(episode.script);
const clips = [];
for (const [index, chunk] of chunks.entries()) {
  console.log(`Rendering audio chunk ${index + 1} of ${chunks.length}`);
  clips.push(await speech.synthesize(chunk));
}
const silence = Buffer.alloc(12_000);
const pcm = Buffer.concat(clips.flatMap((clip, index) => index === clips.length - 1 ? [clip.pcm] : [clip.pcm, silence]));
const output = process.env.AUDIO_OUTPUT ?? resolve(dirname(fileURLToPath(import.meta.url)), '../../../media/episode.wav');
writeFileSync(output, pcmToWav(pcm));
console.log(JSON.stringify({ episodeId: episode.id, output, chunks: chunks.length, bytes: pcm.length + 44,
  mimeType: clips[0].mimeType, usage: clips.map(clip => clip.usage) }, null, 2));
