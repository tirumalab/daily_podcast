export interface SelectionCandidate {
  id: string;
  title: string;
  summary: string;
  topic: string;
  geography: string;
  sourceCount: number;
  sourceTypes: string[];
  recentlyCovered: boolean;
}

export interface StoryDecision {
  id: string;
  decision: 'lead' | 'secondary' | 'signal' | 'exclude';
  importance: number;
  relevance: number;
  materiallyNew: boolean;
  rationale: string;
}

export interface SelectionResult {
  connectiveIdea: string;
  decisions: StoryDecision[];
}

export interface JsonModel {
  generate(prompt: string): Promise<unknown>;
}

export function buildSelectionPrompt(candidates: SelectionCandidate[]) {
  return `You are the senior editor of a personal technology briefing for an experienced AI product manager.

All candidates below already passed source, rumor, and provenance gates. Judge their editorial value; do not attempt to verify them. Prioritize AI products and models, big-tech strategy, consumer technology, and meaningful startup developments. Focus on the US and India. Enterprise software, regulation, semiconductors, and infrastructure qualify when they materially affect higher-priority topics.

Hard rules:
- Do not repeat recently covered stories unless a material new fact changes the interpretation.
- Prefer fewer stories over filler.
- Use only candidate IDs and facts supplied below. Never invent a source or fact.

Return JSON with "connectiveIdea" and "decisions". Each decision must contain: id, decision (lead|secondary|signal|exclude), importance (integer 0..4), relevance (integer 0..4), materiallyNew, and a concise rationale. Exactly one lead is allowed; zero is valid on a slow-news day.

Candidates:
${JSON.stringify(candidates)}`;
}

export async function selectStories(model: JsonModel, candidates: SelectionCandidate[]) {
  const raw = await model.generate(buildSelectionPrompt(candidates));
  return validateSelection(raw, new Set(candidates.map(candidate => candidate.id)));
}

export function validateSelection(value: unknown, candidateIds: Set<string>): SelectionResult {
  if (!value || typeof value !== 'object') throw new Error('Selection output must be an object');
  const result = value as Partial<SelectionResult>;
  if (typeof result.connectiveIdea !== 'string' || !Array.isArray(result.decisions)) throw new Error('Selection output is incomplete');
  const seen = new Set<string>();
  let leads = 0;
  for (const item of result.decisions) {
    if (!item || !candidateIds.has(item.id) || seen.has(item.id)) throw new Error('Selection contains an invalid candidate');
    if (!['lead', 'secondary', 'signal', 'exclude'].includes(item.decision)) throw new Error('Selection contains an invalid decision');
    if (![item.importance, item.relevance].every(score => Number.isInteger(score) && score >= 0 && score <= 4)) throw new Error('Selection contains an invalid score');
    if (typeof item.materiallyNew !== 'boolean' || typeof item.rationale !== 'string' || item.rationale.length > 240) throw new Error('Selection contains invalid reasoning');
    if (item.decision === 'lead') leads++;
    seen.add(item.id);
  }
  if (leads > 1) throw new Error('Selection may contain at most one lead');
  if (seen.size !== candidateIds.size) throw new Error('Selection must decide every candidate');
  return result as SelectionResult;
}
