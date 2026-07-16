interface GeminiAudioResponse {
  candidates?: Array<{ content?: { parts?: Array<{ inlineData?: { data?: string; mimeType?: string } }> } }>;
  usageMetadata?: Record<string, unknown>;
}

export class GeminiSpeech {
  constructor(private readonly apiKey: string, private readonly model = 'gemini-2.5-flash-preview-tts',
    private readonly voice = 'Charon', private readonly fetcher: typeof fetch = fetch) {}

  async synthesize(script: string) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:generateContent`;
    const request = { contents: [{ parts: [{ text: `Read this technology briefing in an inquisitive, candid, composed voice. Use natural pacing and restrained emphasis. Do not add or omit words.\n\n${script}` }] }],
      generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: this.voice } } } } };
    let response: Response | null = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try { response = await this.fetcher(url, { method: 'POST', signal: AbortSignal.timeout(120_000),
        headers: { 'content-type': 'application/json', 'x-goog-api-key': this.apiKey }, body: JSON.stringify(request) }); }
      catch (error) { if (attempt === 1) throw error; else continue; }
      if (![429, 503].includes(response.status) || attempt === 1) break;
      const detail = await response.clone().text();
      const retrySeconds = Number(response.headers.get('retry-after') ?? detail.match(/retry in ([\d.]+)s/i)?.[1] ?? 2);
      await new Promise(resolve => setTimeout(resolve, Math.min(60, retrySeconds + 1) * 1000));
    }
    if (!response?.ok) throw new Error(`Gemini speech request failed with ${response?.status}: ${response ? (await response.text()).slice(0, 500) : 'no response'}`);
    const body = await response.json() as GeminiAudioResponse;
    const audio = body.candidates?.[0]?.content?.parts?.find(part => part.inlineData?.data)?.inlineData;
    if (!audio?.data) throw new Error('Gemini returned no audio');
    return { pcm: Buffer.from(audio.data, 'base64'), mimeType: audio.mimeType ?? 'audio/L16;rate=24000', usage: body.usageMetadata };
  }
}

export function pcmToWav(pcm: Buffer, sampleRate = 24_000) {
  const header = Buffer.alloc(44); const bytesPerSecond = sampleRate * 2;
  header.write('RIFF', 0); header.writeUInt32LE(36 + pcm.length, 4); header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24); header.writeUInt32LE(bytesPerSecond, 28);
  header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34); header.write('data', 36); header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

export function chunkScript(script: string, maxCharacters = 900) {
  const chunks: string[] = [];
  for (const paragraph of script.split(/\n\s*\n/).map(value => value.trim()).filter(Boolean)) {
    if (chunks.length && chunks.at(-1)!.length + paragraph.length + 2 <= maxCharacters) chunks[chunks.length - 1] += `\n\n${paragraph}`;
    else if (paragraph.length <= maxCharacters) chunks.push(paragraph);
    else {
      const sentences = paragraph.match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? [paragraph];
      for (const sentence of sentences) {
        if (chunks.length && chunks.at(-1)!.length + sentence.length <= maxCharacters) chunks[chunks.length - 1] += sentence;
        else chunks.push(sentence.trim());
      }
    }
  }
  return chunks;
}
