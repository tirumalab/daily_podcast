import assert from 'node:assert/strict';
import test from 'node:test';
import { GeminiSpeech, pcmToWav } from '../src/tts.ts';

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
