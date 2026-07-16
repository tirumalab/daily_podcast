import type { JsonModel } from './selection.ts';

export const selectionJsonSchema = {
  type: 'object', additionalProperties: false, required: ['connectiveIdea', 'decisions'],
  properties: {
    connectiveIdea: { type: 'string' },
    decisions: { type: 'array', items: {
      type: 'object', additionalProperties: false,
      required: ['id', 'decision', 'importance', 'relevance', 'materiallyNew', 'rationale'],
      properties: {
        id: { type: 'string' },
        decision: { type: 'string', enum: ['lead', 'secondary', 'signal', 'exclude'] },
        importance: { type: 'integer', minimum: 0, maximum: 4 },
        relevance: { type: 'integer', minimum: 0, maximum: 4 },
        materiallyNew: { type: 'boolean' },
        rationale: { type: 'string', maxLength: 240 },
      },
    } },
  },
} as const;

interface GeminiResponse {
  candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; totalTokenCount?: number };
}

export class GeminiJsonModel implements JsonModel {
  constructor(
    private readonly apiKey: string,
    private readonly model = 'gemini-3-flash-preview',
    private readonly fetcher: typeof fetch = fetch,
    private readonly onUsage: (usage: GeminiResponse['usageMetadata']) => void = () => {},
    private readonly responseSchema: object = selectionJsonSchema,
    private readonly timeoutMs = 20_000,
  ) {}

  async generate(prompt: string) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:generateContent`;
    const requestBody = JSON.stringify({ contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json', responseJsonSchema: this.responseSchema } });
    let response: Response | null = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        response = await this.fetcher(url, { method: 'POST', signal: AbortSignal.timeout(this.timeoutMs),
          headers: { 'content-type': 'application/json', 'x-goog-api-key': this.apiKey }, body: requestBody });
      } catch (error) {
        if (attempt === 1) throw error;
        continue;
      }
      if (![429, 503].includes(response.status) || attempt === 1) break;
      const retryAfter = Number(response.headers.get('retry-after') ?? 1);
      await new Promise(resolve => setTimeout(resolve, Math.min(retryAfter, 2) * 1000));
    }
    if (!response) throw new Error('Gemini request was not attempted');
    if (!response.ok) {
      const detail = (await response.text()).replace(/\s+/g, ' ').slice(0, 500);
      throw new Error(`Gemini request failed with ${response.status}: ${detail}`);
    }
    const responseBody = await response.json() as GeminiResponse;
    this.onUsage(responseBody.usageMetadata);
    const text = responseBody.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new Error('Gemini returned no structured output');
    return JSON.parse(text) as unknown;
  }
}
