import { serve } from '@hono/node-server';
import { migrate, openDatabase } from '@daily-dispatch/db';
import { Hono } from 'hono';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const app = new Hono();
const here = dirname(fileURLToPath(import.meta.url));
const db = openDatabase(process.env.DATABASE_PATH ?? resolve(here, '../../../data/dispatch.db'));
migrate(db);

function loadChapters(episodeId: string) {
  const chapters = db.prepare(`SELECT id, cluster_id AS clusterId, eyebrow, title, summary, why_it_matters AS whyItMatters,
    start_seconds AS startSeconds, duration_seconds AS durationSeconds
    FROM episode_segments WHERE episode_id = ? ORDER BY position`).all(episodeId) as Array<Record<string, unknown>>;
  return chapters.map(chapter => {
    const sources = chapter.clusterId ? db.prepare(`SELECT si.id, si.title, si.canonical_url AS url,
      s.name AS publisher, s.source_type AS kind FROM cluster_items ci
      JOIN source_items si ON si.id = ci.source_item_id JOIN sources s ON s.id = si.source_id
      WHERE ci.cluster_id = ? ORDER BY s.source_type, s.name`).all(String(chapter.clusterId)) : [];
    const { clusterId: _, ...publicChapter } = chapter;
    return { ...publicChapter, sources };
  });
}

app.get('/api/v1/health', c => c.json({ status: 'ok' }));
app.get('/api/v1/ready', c => c.json({ status: 'ready', storage: 'local' }));
app.get('/api/v1/episodes', c => {
  const items = db.prepare(`SELECT id, episode_type AS type, title, editor_note AS editorNote,
    duration_seconds AS durationSeconds, published_at AS publishedAt
    FROM episodes WHERE status = 'published' ORDER BY published_at DESC`).all();
  return c.json({ items, nextCursor: null });
});
app.get('/api/v1/episodes/current', c => {
  const episode = db.prepare(`SELECT id, episode_type AS type, title, editor_note AS editorNote,
    duration_seconds AS durationSeconds, published_at AS publishedAt
    FROM episodes WHERE status = 'published' ORDER BY published_at DESC LIMIT 1`).get() as Record<string, unknown> | undefined;
  if (!episode) return c.json({ error: { code: 'NO_EDITION', message: 'No edition cleared the editorial bar.' } }, 404);
  const chapters = loadChapters(String(episode.id));
  return c.json({ ...episode, editionNumber: 1, chapters });
});
app.get('/api/v1/episodes/:id', c => {
  const episode = db.prepare(`SELECT id, episode_type AS type, title, editor_note AS editorNote,
    duration_seconds AS durationSeconds, published_at AS publishedAt
    FROM episodes WHERE id = ? AND status = 'published'`).get(c.req.param('id')) as Record<string, unknown> | undefined;
  if (!episode) return c.json({ error: { code: 'EPISODE_NOT_FOUND', message: 'Episode was not found.' } }, 404);
  const chapters = loadChapters(String(episode.id));
  return c.json({ ...episode, editionNumber: 1, chapters });
});

if (process.env.NODE_ENV !== 'test') {
  serve({ fetch: app.fetch, port: Number(process.env.PORT ?? 8787) });
}
