import assert from 'node:assert/strict';
import test from 'node:test';
import { claimNextJob, completeJob, enqueueJob, migrate, openDatabase } from '../src/index.ts';

test('jobs are idempotent and leased once', () => {
  const db = openDatabase(); migrate(db);
  const input = { id: 'job-1', jobType: 'ingest', idempotencyKey: 'ingest:2026-07-16' };
  enqueueJob(db, input); enqueueJob(db, input);
  assert.equal(db.prepare('SELECT count(*) AS count FROM jobs').get()!.count, 1);
  assert.equal(claimNextJob(db, 'worker-a')?.['id'], 'job-1');
  assert.equal(claimNextJob(db, 'worker-b'), null);
  completeJob(db, 'job-1', { items: 3 });
  assert.equal(db.prepare('SELECT state FROM jobs WHERE id = ?').get('job-1')!.state, 'succeeded');
});

test('an expired lease can be reclaimed', () => {
  const db = openDatabase(); migrate(db);
  enqueueJob(db, { id: 'job-2', jobType: 'rank', idempotencyKey: 'rank:1', availableAt: '2026-01-01T00:00:00.000Z' });
  claimNextJob(db, 'worker-a', new Date('2026-01-01T00:00:00.000Z'), 10);
  assert.equal(claimNextJob(db, 'worker-b', new Date('2026-01-01T00:00:11.000Z'))?.leased_by, 'worker-b');
});
