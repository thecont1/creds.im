// GET /opman/api/overview — headline stats from the c2pa-verify-api D1
// database. Fast path: no GraphQL, so the cards render even when analytics
// is unavailable.

import { json, error, currentMonth, isoHoursAgo, isoDaysAgo } from '../_lib/http.js';

async function one(db, sql, ...binds) {
  const r = await db.prepare(sql).bind(...binds).first();
  return r ?? {};
}

export async function onRequestGet(context) {
  const db = context.env.DB;
  if (!db) return error('D1 binding DB is not configured', 503);

  const month = currentMonth();
  const d1 = isoDaysAgo(1);
  const d7 = isoDaysAgo(7);

  const [statusRows, inflight, recent, failed24h, weekStats, avgProc, keys, usage, receipts, topKeys] =
    await Promise.all([
      db.prepare('SELECT status, COUNT(*) AS n FROM jobs GROUP BY status').all(),
      one(db, `SELECT COUNT(*) AS n FROM jobs WHERE status IN ('queued','awaiting_upload','processing')`),
      one(db, `SELECT COUNT(*) AS n FROM jobs WHERE created_at >= ?`, d1),
      one(db, `SELECT COUNT(*) AS n FROM jobs WHERE status = 'failed' AND created_at >= ?`, d1),
      one(db, `SELECT COUNT(*) AS n FROM jobs WHERE created_at >= ?`, d7),
      one(db, `SELECT AVG((julianday(completed_at) - julianday(created_at)) * 86400.0) AS avg_sec
                FROM jobs WHERE status = 'succeeded' AND completed_at >= ?`, d7),
      db.prepare(`SELECT tier, type,
                    COUNT(*) AS total,
                    SUM(CASE WHEN revoked_at IS NULL THEN 1 ELSE 0 END) AS active
                  FROM keys GROUP BY tier, type ORDER BY tier, type`).all(),
      one(db, `SELECT COALESCE(SUM(verify_count),0) AS verifies, COALESCE(SUM(bytes_total),0) AS bytes
                FROM usage WHERE month = ?`, month),
      one(db, `SELECT COUNT(*) AS n FROM quota_receipts WHERE month = ?`, month),
      db.prepare(`SELECT k.display_prefix, k.tier, k.type, u.verify_count, u.bytes_total
                  FROM usage u JOIN keys k ON k.id = u.key_id
                  WHERE u.month = ? ORDER BY u.verify_count DESC LIMIT 8`).bind(month).all(),
    ]);

  const byStatus = {};
  for (const r of statusRows.results ?? []) byStatus[r.status] = r.n;

  return json({
    ok: true,
    generated_at: new Date().toISOString(),
    month,
    jobs: {
      by_status: byStatus,
      in_flight: inflight.n ?? 0,
      created_24h: recent.n ?? 0,
      failed_24h: failed24h.n ?? 0,
      created_7d: weekStats.n ?? 0,
      avg_processing_sec_7d: avgProc.avg_sec != null ? Math.round(avgProc.avg_sec * 10) / 10 : null,
    },
    keys: {
      groups: (keys.results ?? []).map((r) => ({
        tier: r.tier, type: r.type, total: r.total, active: r.active,
      })),
      total: (keys.results ?? []).reduce((a, r) => a + (r.total ?? 0), 0),
    },
    usage: {
      month,
      verifies: usage.verifies ?? 0,
      bytes: usage.bytes ?? 0,
      quota_receipts: receipts.n ?? 0,
      top_keys: (topKeys.results ?? []).map((r) => ({
        prefix: r.display_prefix, tier: r.tier, type: r.type,
        verifies: r.verify_count, bytes: r.bytes_total,
      })),
    },
  });
}
