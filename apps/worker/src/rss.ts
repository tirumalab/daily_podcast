import { createHash } from 'node:crypto';
import { XMLParser } from 'fast-xml-parser';
import type { DispatchDatabase } from '@daily-dispatch/db';
import { canonicalUrl } from './pipeline.ts';

export interface FeedSource {
  id: string; name: string; domain: string; feedUrl: string;
  sourceType: 'primary' | 'reporting' | 'analysis';
}

export interface FeedItem {
  id: string; title: string; url: string; summary: string; publishedAt: string;
}

const parser = new XMLParser({ ignoreAttributes: false, trimValues: true });
const list = <T>(value: T | T[] | undefined): T[] => value === undefined ? [] : Array.isArray(value) ? value : [value];
const text = (value: unknown) => typeof value === 'string' ? value : value && typeof value === 'object' && '#text' in value ? String((value as { '#text': unknown })['#text']) : '';
const clean = (value: unknown) => text(value).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const date = (value: string) => { const parsed = new Date(value); return Number.isNaN(parsed.valueOf()) ? '' : parsed.toISOString(); };

export function parseFeed(xml: string): FeedItem[] {
  const parsed = parser.parse(xml);
  const rss = list(parsed?.rss?.channel?.item).map((item: Record<string, unknown>) => ({
    id: text(item.guid) || text(item.link), title: text(item.title), url: text(item.link),
    summary: clean(item.description), publishedAt: date(text(item.pubDate)),
  }));
  const atom = list(parsed?.feed?.entry).map((item: Record<string, unknown>) => {
    const links = list(item.link) as Array<Record<string, unknown>>;
    const href = links.find(link => link['@_rel'] === 'alternate')?.['@_href'] ?? links[0]?.['@_href'];
    return { id: text(item.id) || String(href ?? ''), title: clean(item.title), url: String(href ?? ''),
      summary: clean(item.summary) || clean(item.content), publishedAt: date(text(item.published) || text(item.updated)) };
  });
  return [...rss, ...atom].filter(item => item.id && item.title && item.url && item.publishedAt);
}

export async function fetchFeed(source: FeedSource, fetcher: typeof fetch = fetch) {
  const response = await fetcher(source.feedUrl, { signal: AbortSignal.timeout(10_000), headers: { 'user-agent': 'DailyDispatch/0.1' } });
  if (!response.ok) throw new Error(`Feed ${source.id} returned ${response.status}`);
  return parseFeed(await response.text());
}

export function persistFeedItems(db: DispatchDatabase, source: FeedSource, items: FeedItem[], retrievedAt = new Date().toISOString()) {
  db.prepare(`INSERT OR IGNORE INTO sources (id, name, domain, source_type, approval_status)
    VALUES (?, ?, ?, ?, 'approved')`).run(source.id, source.name, source.domain, source.sourceType);
  const insert = db.prepare(`INSERT OR IGNORE INTO source_items
    (id, source_id, canonical_url, title, summary, published_at, retrieved_at, content_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
  for (const item of items) insert.run(`${source.id}:${item.id}`, source.id, canonicalUrl(item.url), item.title, item.summary, item.publishedAt,
    retrievedAt, createHash('sha256').update(`${item.title}\n${item.summary}`).digest('hex'));
}
