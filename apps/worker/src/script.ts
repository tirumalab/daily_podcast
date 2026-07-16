import type { DispatchDatabase } from '@daily-dispatch/db';
import type { JsonModel } from './selection.ts';

export const scriptPromptVersion = 'script-v2';
export const scriptJsonSchema = {
  type: 'object', additionalProperties: false, required: ['segments'], properties: {
    segments: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['clusterId', 'blocks'], properties: {
      clusterId: { type: 'string' },
      blocks: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['kind', 'text', 'sourceItemIds'], properties: {
        kind: { type: 'string', enum: ['fact', 'interpretation', 'transition'] }, text: { type: 'string', maxLength: 4000 },
        sourceItemIds: { type: 'array', items: { type: 'string' } },
      } } },
    } } },
  },
} as const;

interface ScriptBlock { kind: 'fact' | 'interpretation' | 'transition'; text: string; sourceItemIds: string[] }
interface ScriptSegment { clusterId: string; blocks: ScriptBlock[] }
interface ScriptResult { segments: ScriptSegment[] }
interface Evidence { id: string; title: string; publisher: string; content: string }
interface ClusterEvidence { clusterId: string; title: string; whyItMatters: string; evidence: Evidence[] }

export function buildScriptPrompt(episode: unknown) {
  return `Write an original spoken technology briefing for a technically fluent product leader. Aim for 1,900–2,400 words, but prefer a shorter evidence-safe script over filler.

Story shape: choose one central question or tension that connects the selected developments. Cold-open on a concrete consequence, contradiction, or scene; delay the explanation just long enough to create curiosity. Build through cause and effect, reveal the counterintuitive insight, explain the stakes, test the strongest caveat, and close on specific signals that could prove the interpretation right or wrong. Treat secondary stories as evidence in that arc, not as a list of article summaries.

Voice: engaging, inquisitive, candid, precise, and conversational. Vary sentence length and use restrained analogies only when they clarify the mechanism. Trust the listener to understand AI products and strategy without announcing their job or expertise. Never say “for an AI PM,” “as a PM,” “for product leaders,” “why you should care,” or other audience labels. Do not imitate or name any living creator. Avoid hype, throat-clearing, generic relevance claims, repeated section formulas, and empty transitions.

Evidence rules: use only supplied evidence. Attribute company claims. Separate fact from interpretation. Never invent quotes, numbers, events, or sources. Return every supplied cluster once and in order. Split narration into fact, interpretation, and transition blocks. Fact and interpretation blocks must cite sourceItemIds from that cluster. Transitions cite nothing and introduce no new facts. Do not speak citation markers, headings, stage directions, or host identity.

Episode evidence:
${JSON.stringify(episode)}`;
}

export async function generateScript(db: DispatchDatabase, episodeId: string, model: JsonModel) {
  const episode = db.prepare("SELECT id, title, duration_seconds FROM episodes WHERE id = ? AND status = 'draft'").get(episodeId);
  if (!episode) throw new Error('Draft episode was not found');
  const rows = db.prepare(`SELECT es.cluster_id AS clusterId, es.title, es.why_it_matters AS whyItMatters,
    i.id AS sourceId, i.title AS sourceTitle, s.name AS publisher, i.content_text AS content
    FROM episode_segments es JOIN cluster_items ci ON ci.cluster_id = es.cluster_id
    JOIN source_items i ON i.id = ci.source_item_id JOIN sources s ON s.id = i.source_id
    WHERE es.episode_id = ? ORDER BY es.position, s.source_type, s.name`).all(episodeId) as Array<Record<string, unknown>>;
  if (!rows.length || rows.some(row => String(row.content).length < 200)) throw new Error('Every selected source must be researched before scripting');
  const clusters = new Map<string, ClusterEvidence>();
  for (const row of rows) {
    const clusterId = String(row.clusterId);
    const group = clusters.get(clusterId) ?? { clusterId, title: String(row.title), whyItMatters: String(row.whyItMatters), evidence: [] };
    group.evidence.push({ id: String(row.sourceId), title: String(row.sourceTitle), publisher: String(row.publisher), content: String(row.content).slice(0, 12_000) });
    clusters.set(clusterId, group);
  }
  const raw = await model.generate(buildScriptPrompt({ episode, segments: [...clusters.values()] }));
  const script = validateScript(raw, clusters);
  const generatedAt = new Date().toISOString();
  db.exec('BEGIN');
  try {
    for (const segment of script.segments) {
      const text = segment.blocks.map(block => block.text.trim()).join('\n\n');
      db.prepare(`UPDATE episode_segments SET script_json = ?, script_text = ? WHERE episode_id = ? AND cluster_id = ?`)
        .run(JSON.stringify(segment.blocks), text, episodeId, segment.clusterId);
    }
    db.prepare(`UPDATE episodes SET script_verification_status = 'provenance_verified', script_generated_at = ?, script_prompt_version = ? WHERE id = ?`)
      .run(generatedAt, scriptPromptVersion, episodeId);
    db.exec('COMMIT');
  } catch (error) { db.exec('ROLLBACK'); throw error; }
  const words = script.segments.flatMap(segment => segment.blocks).reduce((sum, block) => sum + block.text.trim().split(/\s+/).length, 0);
  return { episodeId, words, estimatedMinutes: Math.round(words / 150), segments: script.segments.length };
}

export function validateScript(value: unknown, clusters: Map<string, ClusterEvidence>): ScriptResult {
  if (!value || typeof value !== 'object' || !Array.isArray((value as ScriptResult).segments)) throw new Error('Script output is incomplete');
  const result = value as ScriptResult; const seen = new Set<string>(); let words = 0;
  for (const segment of result.segments) {
    const cluster = clusters.get(segment.clusterId);
    if (!cluster || seen.has(segment.clusterId) || !Array.isArray(segment.blocks) || !segment.blocks.length) throw new Error('Script contains an invalid segment');
    const allowed = new Set(cluster.evidence.map(item => item.id));
    for (const block of segment.blocks) {
      if (!['fact', 'interpretation', 'transition'].includes(block.kind) || typeof block.text !== 'string' || !Array.isArray(block.sourceItemIds)) throw new Error('Script contains an invalid block');
      if (block.kind === 'transition' ? block.sourceItemIds.length : !block.sourceItemIds.length || block.sourceItemIds.some(id => !allowed.has(id))) throw new Error('Script contains invalid provenance');
      words += block.text.trim().split(/\s+/).length;
    }
    seen.add(segment.clusterId);
  }
  if (seen.size !== clusters.size) throw new Error('Script must cover every outline segment');
  if (words < 1200 || words > 2600) throw new Error(`Script duration is outside the safe range (${words} words)`);
  return result;
}
