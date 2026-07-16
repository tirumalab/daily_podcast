# Budget-first Architecture

## Decision

Start locally, then deploy one Dockerized application to a small VPS. Use a static mobile PWA, TypeScript API/worker, SQLite in WAL mode, a database-backed job queue, local media storage, FFmpeg, RSS-first retrieval, and provider adapters for paid LLM/TTS calls.

Do not add Redis, Kafka, Kubernetes, a paid vector database, or a managed workflow engine for the personal MVP.

## Agent boundaries

`collect → cluster → rank → research → outline → draft → verify → render → publish`

The ranker cannot publish. The researcher retrieves only approved sources. The writer receives evidence packs and cannot invent substantive claims. The verifier returns structured defects. The publisher is a deterministic policy gate.

Each stage writes a versioned artifact so failures resume at the failed stage. Revision loops have fixed iteration, token, time, and cost budgets.

## Android path

The web app is one API client. Server state remains authoritative and media uses standard URLs with byte-range support. A later Kotlin/Compose client can generate models from the same OpenAPI contract and add Media3, WorkManager, MediaSession, and Android Auto templates without rewriting the backend.

## Cost policy

- Deduplicate and apply deterministic rules before model calls.
- Research only top-ranked clusters.
- Cache extraction and evidence packs across editions.
- Use small models for classification and a capable model only for narrative tasks.
- Render speech only after script approval.
- Limit revisions to one or two passes.
- Compare local and paid TTS before selecting a production voice.

The initial planning range is roughly $10–30/month for a lean personal deployment, with model and voice usage expected to exceed infrastructure cost.
