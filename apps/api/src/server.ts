import { serve } from '@hono/node-server';
import { Hono } from 'hono';

export const app = new Hono();
app.get('/api/v1/health', c => c.json({ status: 'ok' }));
app.get('/api/v1/ready', c => c.json({ status: 'ready', storage: 'local' }));
app.get('/api/v1/episodes', c => c.json({ items: [], nextCursor: null }));

if (process.env.NODE_ENV !== 'test') {
  serve({ fetch: app.fetch, port: Number(process.env.PORT ?? 8787) });
}
