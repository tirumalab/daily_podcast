import type { DispatchDatabase } from '@daily-dispatch/db';

const decode = (value: string) => value.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"')
  .replace(/&#39;|&apos;/g, "'").replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));

export function extractArticleText(html: string) {
  const main = html.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i)?.[1] ?? html;
  return decode(main.replace(/<(script|style|nav|footer)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, 20_000);
}

export async function researchSelectedStories(db: DispatchDatabase, fetcher: typeof fetch = fetch) {
  const items = db.prepare(`SELECT DISTINCT i.id, i.canonical_url FROM source_items i
    JOIN cluster_items ci ON ci.source_item_id = i.id JOIN story_clusters c ON c.id = ci.cluster_id
    WHERE c.status = 'selected' AND i.content_text = ''`).all() as Array<{ id: string; canonical_url: string }>;
  const outcomes = [];
  for (const item of items) {
    try {
      const response = await fetcher(item.canonical_url, { signal: AbortSignal.timeout(15_000), headers: { 'user-agent': 'DailyDispatch/0.1' } });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const content = extractArticleText(await response.text());
      if (content.length < 200) throw new Error('Article text was too short');
      db.prepare('UPDATE source_items SET content_text = ?, researched_at = ? WHERE id = ?').run(content, new Date().toISOString(), item.id);
      outcomes.push({ id: item.id, status: 'ok', characters: content.length });
    } catch (error) { outcomes.push({ id: item.id, status: 'failed', error: error instanceof Error ? error.message : String(error) }); }
  }
  return outcomes;
}
