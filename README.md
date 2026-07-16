# Daily Dispatch

A personalized technology briefing for the commute. The product turns a small
number of consequential, well-sourced technology stories into morning, evening,
and weekend audio editions.

## Repository layout

- `apps/web` — mobile-first PWA
- `apps/api` — low-cost HTTP API and worker entrypoint
- `packages/contracts` — shared API types and schemas
- `docs` — product, editorial, UI, and architecture decisions

## Development

```bash
npm install
npm run dev
```

The first implementation checkpoint uses sample editorial data. No external AI,
search, or text-to-speech service is required to run it.
