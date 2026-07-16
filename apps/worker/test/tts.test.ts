import assert from 'node:assert/strict';
import test from 'node:test';
import { chunkScript, GeminiSpeech, pcmToWav } from '../src/tts.ts';

test('speech generation requests audio and returns decoded PCM', async () => {
  let body: Record<string, any> | undefined;
  const fetcher: typeof fetch = async (_, init) => {
    body = JSON.parse(String(init?.body));
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { data: Buffer.from('audio').toString('base64'), mimeType: 'audio/L16;rate=24000' } }] } }] }));
  };
  const audio = await new GeminiSpeech('key', undefined, undefined, fetcher).synthesize('Briefing');
  assert.equal(audio.pcm.toString(), 'audio');
  assert.deepEqual(body!.generationConfig.responseModalities, ['AUDIO']);
  const wav = pcmToWav(audio.pcm);
  assert.equal(wav.subarray(0, 4).toString(), 'RIFF');
  assert.equal(wav.readUInt32LE(40), 5);
});

test('long scripts split at paragraph boundaries', () => {
  const chunks = chunkScript(`${'First sentence. '.repeat(80)}\n\n${'Second paragraph. '.repeat(80)}`, 500);
  assert.ok(chunks.length > 2);
  assert.ok(chunks.every(chunk => chunk.length <= 500));
});
