import assert from 'node:assert/strict';
import test from 'node:test';
import { GeminiJsonModel } from '../src/gemini.ts';

test('Gemini adapter requests strict JSON without leaking the key in the URL', async () => {
  let request: { url: string; init?: RequestInit } | undefined;
  const fetcher: typeof fetch = async (url, init) => {
    request = { url: String(url), init };
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"connectiveIdea":"A shift","decisions":[]}' }] } }] }), { status: 200 });
  };
  const result = await new GeminiJsonModel('secret-key', 'gemini-3-flash-preview', fetcher).generate('Rank these stories');
  assert.deepEqual(result, { connectiveIdea: 'A shift', decisions: [] });
  assert.doesNotMatch(request!.url, /secret-key/);
  assert.equal(new Headers(request!.init?.headers).get('x-goog-api-key'), 'secret-key');
  const body = JSON.parse(String(request!.init?.body));
  assert.equal(body.generationConfig.responseMimeType, 'application/json');
  assert.equal(body.generationConfig.responseJsonSchema.additionalProperties, false);
});

test('Gemini adapter fails clearly on provider errors', async () => {
  const fetcher: typeof fetch = async () => new Response('rate limited', { status: 429, headers: { 'retry-after': '0' } });
  await assert.rejects(() => new GeminiJsonModel('key', undefined, fetcher).generate('prompt'), /429/);
});

test('Gemini adapter retries one transient provider failure', async () => {
  let calls = 0;
  const fetcher: typeof fetch = async () => ++calls === 1
    ? new Response('busy', { status: 503, headers: { 'retry-after': '0' } })
    : new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"connectiveIdea":"Recovered","decisions":[]}' }] } }] }));
  const result = await new GeminiJsonModel('key', undefined, fetcher).generate('prompt');
  assert.equal(calls, 2);
  assert.deepEqual(result, { connectiveIdea: 'Recovered', decisions: [] });
});

test('Gemini adapter retries one network timeout', async () => {
  let calls = 0;
  const fetcher: typeof fetch = async () => {
    if (++calls === 1) throw new DOMException('timed out', 'TimeoutError');
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"connectiveIdea":"Recovered","decisions":[]}' }] } }] }));
  };
  await new GeminiJsonModel('key', undefined, fetcher).generate('prompt');
  assert.equal(calls, 2);
});
