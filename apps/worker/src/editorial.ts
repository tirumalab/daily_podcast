import { createHash } from 'node:crypto';
import type { DispatchDatabase } from '@daily-dispatch/db';
import { selectStories, type JsonModel, type SelectionCandidate, type SelectionResult } from './selection.ts';

interface SourceRow {
  id: string; source_id: string; title: string; summary: string; published_at: string; source_type: string;
}
interface CandidateCluster { candidate: SelectionCandidate; items: SourceRow[] }

const stopwords = new Set('a an and are as at be by for from has in is it its of on or that the this to with'.split(' '));
const words = (title: string) => new Set(title.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(word => word.length > 2 && !stopwords.has(word)));
const similarity = (a: string, b: string) => {
  const left = words(a); const right = words(b);
  const overlap = [...left].filter(word => right.has(word)).length;
  return overlap < 2 ? 0 : overlap / new Set([...left, ...right]).size;
};
const hash = (values: string[]) => createHash('sha256').update([...values].sort().join('\n')).digest('hex').slice(0, 20);
const qualifies = (decision: SelectionResult['decisions'][number]) => decision.decision !== 'exclude' && decision.importance >= 3 && decision.relevance >= 3;
const topic = (text: string) => {
  const value = text.toLowerCase();
  if (/\b(ai|artificial intelligence|gemini|model|agent)\b/.test(value)) return 'ai-products';
  if (/\b(android|pixel|consumer|search|youtube)\b/.test(value)) return 'consumer-tech';
  if (/\b(cloud|enterprise|workspace)\b/.test(value)) return 'enterprise-software';
  if (/\b(chip|gpu|semiconductor)\b/.test(value)) return 'semiconductors';
  return 'technology';
};

function candidateClusters(db: DispatchDatabase, now: Date, limit: number): CandidateCluster[] {
  const since = new Date(now.getTime() - 36 * 60 * 60 * 1000).toISOString();
  const rows = db.prepare(`SELECT i.id, i.source_id, i.title, i.summary, i.published_at, s.source_type
    FROM source_items i JOIN sources s ON s.id = i.source_id
    WHERE s.approval_status = 'approved' AND i.published_at >= ? AND length(i.summary) >= 40
    ORDER BY i.published_at DESC, i.id LIMIT ?`).all(since, limit * 3) as unknown as SourceRow[];
  const groups: SourceRow[][] = [];
  for (const row of rows) {
    const group = groups.find(items => similarity(items[0].title, row.title) >= .34);
    group ? group.push(row) : groups.push([row]);
  }
  return groups.filter(items => items.some(item => item.source_type === 'primary') || new Set(items.map(item => item.source_id)).size >= 2)
    .slice(0, limit).map(items => {
      const lead = items.find(item => item.source_type === 'primary') ?? items[0];
      const sourceTypes = [...new Set(items.map(item => item.source_type))];
      return { items, candidate: { id: `cluster-${hash(items.map(item => item.id))}`, title: lead.title,
        summary: lead.summary.slice(0, 700), topic: topic(`${lead.title} ${lead.summary}`), geography: 'us',
        sourceCount: new Set(items.map(item => item.source_id)).size, sourceTypes, recentlyCovered: false } };
    });
}

export function eligibleCandidates(db: DispatchDatabase, now = new Date(), limit = 20) {
  return candidateClusters(db, now, limit).map(cluster => cluster.candidate);
}

export async function rankEligibleStories(db: DispatchDatabase, model: JsonModel, now = new Date()) {
  const clusters = candidateClusters(db, now, 20);
  if (!clusters.length) return { candidates: 0, selected: 0, result: null };
  const result = await selectStories(model, clusters.map(cluster => cluster.candidate));
  persistDecisions(db, clusters, result, now.toISOString());
  return { candidates: clusters.length, selected: result.decisions.filter(qualifies).length, result };
}

function persistDecisions(db: DispatchDatabase, clusters: CandidateCluster[], result: SelectionResult, scoredAt: string) {
  const byId = new Map(clusters.map(cluster => [cluster.candidate.id, cluster]));
  db.exec('BEGIN');
  try {
    for (const decision of result.decisions) {
      const { candidate, items } = byId.get(decision.id)!;
      const times = items.map(item => item.published_at).sort();
      db.prepare(`INSERT OR REPLACE INTO story_clusters
        (id, canonical_title, summary, topic, geography, status, first_seen_at, last_seen_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(candidate.id, candidate.title, candidate.summary, candidate.topic,
          candidate.geography, qualifies(decision) ? 'selected' : 'rejected', times[0], times.at(-1)!);
      for (const item of items) db.prepare('INSERT OR IGNORE INTO cluster_items (cluster_id, source_item_id) VALUES (?, ?)').run(candidate.id, item.id);
      const total = decision.importance * .55 + decision.relevance * .45;
      db.prepare(`INSERT OR REPLACE INTO story_scores
        (cluster_id, relevance, importance, novelty, evidence_quality, narrative_value, speculation_penalty, repetition_penalty, total, rationale, scored_at)
        VALUES (?, ?, ?, ?, ?, 0, 0, 0, ?, ?, ?)`).run(candidate.id, decision.relevance, decision.importance,
          decision.materiallyNew ? 1 : 0, Math.min(1, .5 + candidate.sourceCount * .25), total,
          JSON.stringify({ decision: decision.decision, rationale: decision.rationale, connectiveIdea: result.connectiveIdea }), scoredAt);
    }
    db.exec('COMMIT');
  } catch (error) { db.exec('ROLLBACK'); throw error; }
}

export function assembleEpisodeOutline(db: DispatchDatabase, result: SelectionResult, now = new Date(), type = 'morning') {
  const decisions = result.decisions.filter(qualifies);
  if (!decisions.length) return { status: 'skipped', reason: 'no_stories_cleared_editorial_bar' };
  const localDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  const episodeId = `${type}-${localDate}`;
  const duration = decisions.length === 1 ? 900 : 1080;
  const stories: Array<{ title: string; decision: string; seconds: number }> = [];
  db.exec('BEGIN');
  try {
    db.prepare(`INSERT INTO episodes (id, episode_type, local_date, status, title, editor_note, duration_seconds)
      VALUES (?, ?, ?, 'draft', ?, ?, ?) ON CONFLICT(id) DO UPDATE SET status = 'draft', title = excluded.title,
      editor_note = excluded.editor_note, duration_seconds = excluded.duration_seconds`).run(episodeId, type, localDate, result.connectiveIdea,
        'A model-selected outline awaiting editorial verification before scripting.', duration);
    db.prepare('DELETE FROM episode_segments WHERE episode_id = ?').run(episodeId);
    let start = 0;
    decisions.forEach((decision, index) => {
      const cluster = db.prepare('SELECT canonical_title, summary FROM story_clusters WHERE id = ?').get(decision.id) as { canonical_title: string; summary: string };
      const seconds = index === decisions.length - 1 ? duration - start : Math.round(duration / decisions.length);
      db.prepare(`INSERT INTO episode_segments
        (id, episode_id, cluster_id, position, eyebrow, title, summary, why_it_matters, start_seconds, duration_seconds)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(`${episodeId}-${index + 1}`, episodeId, decision.id, index,
          decision.decision === 'lead' ? 'The lead' : decision.decision === 'signal' ? 'Signal' : 'The turn', cluster.canonical_title,
          cluster.summary, decision.rationale, start, seconds);
      stories.push({ title: cluster.canonical_title, decision: decision.decision, seconds });
      start += seconds;
    });
    db.exec('COMMIT');
  } catch (error) { db.exec('ROLLBACK'); throw error; }
  return { status: 'draft', episodeId, durationSeconds: duration, segments: decisions.length, stories };
}
