// GET /opman/api/jobs — job pipeline detail: daily throughput, recent jobs,
// recent failures. All D1, no GraphQL.

import { json, error, isoDaysAgo } from '../_lib/http.js';

export async function onRequestGet(context) {
  const db = context.env.DB;
  if (!db) return error('D1 binding DB is not configured', 503);

  const d14 = isoDaysAgo(14);
  const d30 = isoDaysAgo(30);

  const [daily, recent, failures, statusDaily, sizeStats] = await Promise.all([
    // succeeded jobs per day, last 14d
    db.prepare(`SELECT substr(completed_at, 1, 10) AS day, COUNT(*) AS n,
                  AVG((julianday(completed_at) - julianday(created_at)) * 86400.0) AS avg_sec
                FROM jobs
                WHERE status = 'succeeded' AND completed_at >= ?
                GROUP BY day ORDER BY day`).bind(d14).all(),
    // recent jobs with key display prefix
    db.prepare(`SELECT j.job_id, j.status, j.size_bytes, j.error,
                  j.created_at, j.completed_at, k.display_prefix, k.tier
                FROM jobs j LEFT JOIN keys k ON k.id = j.key_id
                ORDER BY j.created_at DESC LIMIT 25`).all(),
    // recent failures, last 30d
    db.prepare(`SELECT j.job_id, j.error, j.size_bytes, j.created_at, k.display_prefix
                FROM jobs j LEFT JOIN keys k ON k.id = j.key_id
                WHERE j.status = 'failed' AND j.created_at >= ?
                ORDER BY j.created_at DESC LIMIT 20`).bind(d30).all(),
    // all statuses per day, last 14d (for stacked-ish view)
    db.prepare(`SELECT substr(created_at, 1, 10) AS day, status, COUNT(*) AS n
                FROM jobs WHERE created_at >= ?
                GROUP BY day, status ORDER BY day`).bind(d14).all(),
    // size distribution of succeeded jobs
    db.prepare(`SELECT COUNT(*) AS n,
                  AVG(size_bytes) AS avg_bytes,
                  MAX(size_bytes) AS max_bytes
                FROM jobs WHERE status = 'succeeded'`).first(),
  ]);

  return json({
    ok: true,
    generated_at: new Date().toISOString(),
    daily_succeeded: (daily.results ?? []).map((r) => ({
      day: r.day, count: r.n, avg_sec: r.avg_sec != null ? Math.round(r.avg_sec * 10) / 10 : null,
    })),
    daily_by_status: (statusDaily.results ?? []).map((r) => ({
      day: r.day, status: r.status, count: r.n,
    })),
    recent_jobs: (recent.results ?? []).map((r) => ({
      job_id: r.job_id, status: r.status, size_bytes: r.size_bytes,
      error: r.error ? String(r.error).slice(0, 200) : null,
      created_at: r.created_at, completed_at: r.completed_at,
      key_prefix: r.display_prefix, tier: r.tier,
    })),
    recent_failures: (failures.results ?? []).map((r) => ({
      job_id: r.job_id, error: r.error ? String(r.error).slice(0, 200) : null,
      size_bytes: r.size_bytes, created_at: r.created_at, key_prefix: r.display_prefix,
    })),
    size_stats: sizeStats
      ? {
          count: sizeStats.n ?? 0,
          avg_bytes: sizeStats.avg_bytes != null ? Math.round(sizeStats.avg_bytes) : null,
          max_bytes: sizeStats.max_bytes ?? null,
        }
      : null,
  });
}
