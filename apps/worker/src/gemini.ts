import type { JsonModel } from './selection.ts';

const responseJsonSchema = {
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
  ) {}

  async generate(prompt: string) {
    const response = await this.fetcher(`https://generativelanguage.googleapis.com/v1beta/models/${this.model}:generateContent`, {
      method: 'POST', signal: AbortSignal.timeout(20_000),
      headers: { 'content-type': 'application/json', 'x-goog-api-key': this.apiKey },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json', responseJsonSchema },
      }),
    });
    if (!response.ok) {
      const detail = (await response.text()).replace(/\s+/g, ' ').slice(0, 500);
      throw new Error(`Gemini request failed with ${response.status}: ${detail}`);
    }
    const body = await response.json() as GeminiResponse;
    this.onUsage(body.usageMetadata);
    const text = body.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new Error('Gemini returned no structured output');
    return JSON.parse(text) as unknown;
  }
}
