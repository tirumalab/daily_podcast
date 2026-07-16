import { createHash } from 'node:crypto';
import type { DispatchDatabase } from '@daily-dispatch/db';
import { selectStories, type JsonModel, type SelectionCandidate, type SelectionResult } from './selection.ts';

interface SourceRow {
  id: string; title: string; summary: string; published_at: string; source_type: string;
}

const topic = (text: string) => {
  const value = text.toLowerCase();
  if (/\b(ai|artificial intelligence|gemini|model|agent)\b/.test(value)) return 'ai-products';
  if (/\b(android|pixel|consumer|search|youtube)\b/.test(value)) return 'consumer-tech';
  if (/\b(cloud|enterprise|workspace)\b/.test(value)) return 'enterprise-software';
  if (/\b(chip|gpu|semiconductor)\b/.test(value)) return 'semiconductors';
  return 'technology';
};

export function eligibleCandidates(db: DispatchDatabase, now = new Date(), limit = 20): SelectionCandidate[] {
  const since = new Date(now.getTime() - 36 * 60 * 60 * 1000).toISOString();
  const rows = db.prepare(`SELECT i.id, i.title, i.summary, i.published_at, s.source_type
    FROM source_items i JOIN sources s ON s.id = i.source_id
    WHERE s.approval_status = 'approved' AND s.source_type = 'primary'
      AND i.published_at >= ? AND length(i.summary) >= 40
    ORDER BY i.published_at DESC, i.id LIMIT ?`).all(since, limit) as unknown as SourceRow[];
  return rows.map(row => ({
    id: row.id, title: row.title, summary: row.summary.slice(0, 700),
    topic: topic(`${row.title} ${row.summary}`), geography: 'us',
    sourceCount: 1, sourceTypes: [row.source_type], recentlyCovered: false,
  }));
}

export async function rankEligibleStories(db: DispatchDatabase, model: JsonModel, now = new Date()) {
  const candidates = eligibleCandidates(db, now);
  if (!candidates.length) return { candidates: 0, selected: 0, result: null };
  const result = await selectStories(model, candidates);
  persistDecisions(db, candidates, result, now.toISOString());
  return { candidates: candidates.length, selected: result.decisions.filter(item => item.decision !== 'exclude').length, result };
}

function persistDecisions(db: DispatchDatabase, candidates: SelectionCandidate[], result: SelectionResult, scoredAt: string) {
  const byId = new Map(candidates.map(candidate => [candidate.id, candidate]));
  db.exec('BEGIN');
  try {
    for (const decision of result.decisions) {
      const candidate = byId.get(decision.id)!;
      const clusterId = `cluster-${createHash('sha256').update(candidate.id).digest('hex').slice(0, 20)}`;
      const source = db.prepare('SELECT published_at FROM source_items WHERE id = ?').get(candidate.id) as { published_at: string };
      db.prepare(`INSERT OR REPLACE INTO story_clusters
        (id, canonical_title, summary, topic, geography, status, first_seen_at, last_seen_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(clusterId, candidate.title, candidate.summary, candidate.topic,
          candidate.geography, decision.decision === 'exclude' ? 'rejected' : 'selected', source.published_at, source.published_at);
      db.prepare('INSERT OR IGNORE INTO cluster_items (cluster_id, source_item_id) VALUES (?, ?)').run(clusterId, candidate.id);
      const total = decision.importance * .55 + decision.relevance * .45;
      db.prepare(`INSERT OR REPLACE INTO story_scores
        (cluster_id, relevance, importance, novelty, evidence_quality, narrative_value, speculation_penalty, repetition_penalty, total, rationale, scored_at)
        VALUES (?, ?, ?, ?, 1, 0, 0, 0, ?, ?, ?)`).run(clusterId, decision.relevance, decision.importance,
          decision.materiallyNew ? 1 : 0, total, JSON.stringify({ decision: decision.decision, rationale: decision.rationale, connectiveIdea: result.connectiveIdea }), scoredAt);
    }
    db.exec('COMMIT');
  } catch (error) { db.exec('ROLLBACK'); throw error; }
}
