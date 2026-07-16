import { readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

export type DispatchDatabase = DatabaseSync;

export function openDatabase(path = ':memory:') {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA synchronous = NORMAL;');
  return db;
}

export function migrate(db: DispatchDatabase) {
  const here = dirname(fileURLToPath(import.meta.url));
  const directory = resolve(here, '../migrations');
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
  const applied = db.prepare('SELECT name FROM schema_migrations').all().map(row => String(row.name));
  for (const name of readdirSync(directory).filter(name => name.endsWith('.sql')).sort()) {
    if (applied.includes(name)) continue;
    db.exec('BEGIN');
    try {
      db.exec(readFileSync(resolve(directory, name), 'utf8'));
      db.prepare('INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)').run(name, new Date().toISOString());
      db.exec('COMMIT');
    } catch (error) { db.exec('ROLLBACK'); throw error; }
  }
}

export interface JobInput {
  id: string;
  jobType: string;
  idempotencyKey: string;
  input?: unknown;
  availableAt?: string;
  maxAttempts?: number;
}

export function enqueueJob(db: DispatchDatabase, job: JobInput) {
  const now = new Date().toISOString();
  db.prepare(`INSERT OR IGNORE INTO jobs
    (id, job_type, state, max_attempts, available_at, input_json, idempotency_key, created_at, updated_at)
    VALUES (?, ?, 'pending', ?, ?, ?, ?, ?, ?)`)
    .run(job.id, job.jobType, job.maxAttempts ?? 3, job.availableAt ?? now, JSON.stringify(job.input ?? {}), job.idempotencyKey, now, now);
}

export function claimNextJob(db: DispatchDatabase, workerId: string, now = new Date(), leaseSeconds = 60) {
  const nowIso = now.toISOString();
  const leaseUntil = new Date(now.getTime() + leaseSeconds * 1000).toISOString();
  db.exec('BEGIN IMMEDIATE');
  try {
    const job = db.prepare(`SELECT * FROM jobs
      WHERE (state = 'pending' OR (state = 'leased' AND lease_until < ?)) AND available_at <= ?
      ORDER BY available_at, id LIMIT 1`).get(nowIso, nowIso) as Record<string, unknown> | undefined;
    if (!job) { db.exec('COMMIT'); return null; }
    db.prepare(`UPDATE jobs SET state = 'leased', leased_by = ?, lease_until = ?, attempt_count = attempt_count + 1, updated_at = ? WHERE id = ?`)
      .run(workerId, leaseUntil, nowIso, String(job.id));
    db.exec('COMMIT');
    return { ...job, id: String(job.id), state: 'leased', leased_by: workerId, lease_until: leaseUntil, attempt_count: Number(job.attempt_count) + 1 };
  } catch (error) { db.exec('ROLLBACK'); throw error; }
}

export function completeJob(db: DispatchDatabase, jobId: string, output: unknown) {
  db.prepare(`UPDATE jobs SET state = 'succeeded', output_json = ?, lease_until = NULL, updated_at = ? WHERE id = ?`)
    .run(JSON.stringify(output), new Date().toISOString(), jobId);
}
