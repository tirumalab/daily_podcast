import { createHash } from 'node:crypto';
import type { DispatchDatabase } from '@daily-dispatch/db';

export interface FixtureStory {
  id: string; sourceId: string; url: string; title: string; summary: string;
  publishedAt: string; topic: string; geography: string; importance: number;
  narrativeValue: number; eventKey: string; rumor: boolean; promotional: boolean;
}

const topicWeights: Record<string, number> = {
  'ai-products': 1, 'ai-models': 1, 'big-tech-strategy': .95,
  'consumer-tech': .9, 'enterprise-software': .55,
};

export function canonicalUrl(value: string) {
  const url = new URL(value);
  for (const key of [...url.searchParams.keys()]) if (key.startsWith('utm_')) url.searchParams.delete(key);
  url.hash = '';
  return url.toString();
}

export function ingestFixtures(db: DispatchDatabase, stories: FixtureStory[], retrievedAt: string) {
  const insert = db.prepare(`INSERT OR IGNORE INTO source_items
    (id, source_id, canonical_url, title, summary, published_at, retrieved_at, content_hash)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
  for (const story of stories) {
    const contentHash = createHash('sha256').update(`${story.title}\n${story.summary}`).digest('hex');
    insert.run(story.id, story.sourceId, canonicalUrl(story.url), story.title, story.summary, story.publishedAt, retrievedAt, contentHash);
  }
}

export function clusterAndRank(db: DispatchDatabase, stories: FixtureStory[], scoredAt: string) {
  const groups = new Map<string, FixtureStory[]>();
  for (const story of stories) groups.set(story.eventKey, [...(groups.get(story.eventKey) ?? []), story]);
  const results: Array<{ id: string; total: number; rejected?: string }> = [];
  for (const [eventKey, items] of groups) {
    const lead = [...items].sort((a, b) => a.id.localeCompare(b.id))[0];
    const clusterId = `cluster-${eventKey}`;
    const times = items.map(i => i.publishedAt).sort();
    db.prepare(`INSERT OR REPLACE INTO story_clusters
      (id, canonical_title, summary, topic, geography, status, first_seen_at, last_seen_at)
      VALUES (?, ?, ?, ?, ?, 'candidate', ?, ?)`)
      .run(clusterId, lead.title, lead.summary, lead.topic, lead.geography, times[0], times[times.length - 1]);
    for (const item of items) db.prepare('INSERT OR IGNORE INTO cluster_items (cluster_id, source_item_id) VALUES (?, ?)').run(clusterId, item.id);

    const rumor = items.some(item => item.rumor);
    const relevance = topicWeights[lead.topic] ?? .5;
    const importance = Math.max(...items.map(i => i.importance));
    const evidenceQuality = Math.min(1, .45 + items.length * .25);
    const narrativeValue = Math.max(...items.map(i => i.narrativeValue));
    const promotionalPenalty = items.every(item => item.promotional) ? .5 : 0;
    const speculationPenalty = rumor ? 1 : 0;
    const total = rumor ? 0 : relevance * .3 + importance * .25 + evidenceQuality * .25 + narrativeValue * .2 - promotionalPenalty;
    const rejected = rumor ? 'rumor_or_unverified' : total < .6 ? 'below_editorial_threshold' : undefined;
    const rationale = JSON.stringify({
      primaryReason: rejected ?? `Selected because it materially affects ${lead.topic.replaceAll('-', ' ')}`,
      corroboratingSources: items.length,
      promotionalPenalty,
    });
    db.prepare(`INSERT OR REPLACE INTO story_scores
      (cluster_id, relevance, importance, novelty, evidence_quality, narrative_value, speculation_penalty, repetition_penalty, total, rationale, scored_at)
      VALUES (?, ?, ?, 1, ?, ?, ?, 0, ?, ?, ?)`)
      .run(clusterId, relevance, importance, evidenceQuality, narrativeValue, speculationPenalty, total, rationale, scoredAt);
    db.prepare('UPDATE story_clusters SET status = ? WHERE id = ?').run(rejected ? 'rejected' : 'selected', clusterId);
    results.push({ id: clusterId, total, rejected });
  }
  return results.sort((a, b) => b.total - a.total || a.id.localeCompare(b.id));
}

export function assembleEpisode(db: DispatchDatabase, publishedAt: string) {
  const selected = db.prepare(`SELECT c.*, s.total, s.rationale FROM story_clusters c
    JOIN story_scores s ON s.cluster_id = c.id WHERE c.status = 'selected'
    ORDER BY s.total DESC, c.id LIMIT 3`).all() as Array<Record<string, unknown>>;
  if (!selected.length) return { status: 'skipped', reason: 'no_stories_cleared_editorial_bar' };
  const episodeId = 'morning-2026-07-16';
  db.prepare(`INSERT OR REPLACE INTO episodes
    (id, episode_type, local_date, status, title, editor_note, duration_seconds, published_at)
    VALUES (?, 'morning', '2026-07-16', 'published', ?, ?, ?, ?)`)
    .run(episodeId, 'The new AI race is not about the smartest model',
      'Today’s stories ask where power moves when intelligence becomes abundant.', selected.length * 420, publishedAt);
  selected.forEach((story, index) => {
    db.prepare(`INSERT OR REPLACE INTO episode_segments
      (id, episode_id, cluster_id, position, eyebrow, title, summary, why_it_matters, start_seconds, duration_seconds)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 420)`)
      .run(`segment-${index + 1}`, episodeId, String(story.id), index, index === 0 ? 'The lead' : 'Strategy', String(story.canonical_title),
        String(story.summary), JSON.parse(String(story.rationale)).primaryReason, index * 420);
  });
  return { status: 'published', episodeId };
}
