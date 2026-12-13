// Cloudflare GraphQL Analytics client for opman.
// Requires env.CF_ANALYTICS_TOKEN (API token with Account Analytics:Read)
// and env.CF_ACCOUNT_ID.

const GQL_URL = 'https://api.cloudflare.com/client/v4/graphql';

const QUEUE_NAMES = {
  '5177d3ae1d3441479d8a57d8899a2c84': 'c2pa-verify-jobs',
  'd0eb7ae1a14f47eaa0b7e3825ca37555': 'c2pa-verify-jobs-dlq',
};

const D1_DATABASE_NAMES = {
  '0e4461c8-9386-46f3-84b6-6ab128703f55': 'c2pa-verify-api',
};

async function gql(env, query, variables) {
  const res = await fetch(GQL_URL, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${env.CF_ANALYTICS_TOKEN}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ query, variables }),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok || !body || body.errors?.length) {
    const msg = body?.errors?.map((e) => e.message).join('; ') || `HTTP ${res.status}`;
    throw new Error(`graphql: ${msg}`);
  }
  return body.data;
}

function acct(filter) {
  return `viewer { accounts(filter: {accountTag: $accountTag}) { ${filter} } }`;
}

// --- queries ---------------------------------------------------------------

const Q_WORKER_TRAFFIC = `
query($accountTag: string!, $scriptName: string!, $start: Time!, $end: Time!) {
  ${acct(`workersInvocationsAdaptive(limit: 5000, filter: {
    scriptName: $scriptName, datetime_geq: $start, datetime_leq: $end
  }) {
    sum { requests errors cpuTimeUs requestDuration responseBodySize }
    quantiles { cpuTimeP50 cpuTimeP95 cpuTimeP99 durationP50 durationP99 }
    dimensions { datetimeHour }
  }`)}}
}`;

const Q_WORKER_STATUS = `
query($accountTag: string!, $scriptName: string!, $start: Time!, $end: Time!) {
  ${acct(`workersInvocationsAdaptive(limit: 5000, filter: {
    scriptName: $scriptName, datetime_geq: $start, datetime_leq: $end
  }) {
    sum { requests errors }
    dimensions { httpResponseStatus }
  }`)}}
}`;

const Q_QUEUE_BACKLOG = `
query($accountTag: string!, $start: Time!, $end: Time!) {
  ${acct(`queueBacklogAdaptiveGroups(limit: 2000, filter: {
    datetime_geq: $start, datetime_leq: $end
  }) {
    avg { messages bytes }
    dimensions { queueId datetimeHour }
  }`)}}
}`;

const Q_QUEUE_CONSUMERS = `
query($accountTag: string!, $start: Time!, $end: Time!) {
  ${acct(`queueConsumerMetricsAdaptiveGroups(limit: 2000, filter: {
    datetime_geq: $start, datetime_leq: $end
  }) {
    avg { concurrency }
    dimensions { queueId datetimeHour }
  }`)}}
}`;

const Q_R2_STORAGE = `
query($accountTag: string!, $start: Time!, $end: Time!) {
  ${acct(`r2StorageAdaptiveGroups(limit: 10000, filter: {
    datetime_geq: $start, datetime_leq: $end
  }) {
    max { payloadSize metadataSize objectCount uploadCount }
    dimensions { bucketName date }
  }`)}}
}`;

const Q_R2_OPS = `
query($accountTag: string!, $start: Time!, $end: Time!) {
  ${acct(`r2OperationsAdaptiveGroups(limit: 5000, filter: {
    datetime_geq: $start, datetime_leq: $end
  }) {
    sum { requests responseBytes }
    dimensions { bucketName actionType }
  }`)}}
}`;

const Q_D1_LOAD = `
query($accountTag: string!, $start: Time!, $end: Time!) {
  ${acct(`d1AnalyticsAdaptiveGroups(limit: 2000, filter: {
    datetime_geq: $start, datetime_leq: $end
  }) {
    sum { readQueries writeQueries rowsRead rowsWritten }
    avg { queryBatchTimeMs }
    count
    dimensions { databaseId }
  }`)}}
}`;

const Q_DO_LOAD = `
query($accountTag: string!, $start: Time!, $end: Time!) {
  ${acct(`durableObjectsInvocationsAdaptiveGroups(limit: 2000, filter: {
    datetime_geq: $start, datetime_leq: $end
  }) {
    sum { requests errors wallTime }
    quantiles { cpuTimeP50 cpuTimeP99 }
    dimensions { name scriptName }
  }`)}}
}`;

// --- collectors ------------------------------------------------------------
// Each collector returns { ok, data?, error? } so one failing dataset never
// blanks the whole dashboard.

async function collect(env, name, fn) {
  try {
    return { name, ok: true, data: await fn() };
  } catch (e) {
    return { name, ok: false, error: String(e?.message || e) };
  }
}

function hoursAgoIso(h) {
  return new Date(Date.now() - h * 3600_000).toISOString();
}
function daysAgoIso(d) {
  return new Date(Date.now() - d * 86400_000).toISOString();
}

export async function collectAnalytics(env, scriptName = 'c2pa-verify-api') {
  const now = new Date().toISOString();
  const varsBase = { accountTag: env.CF_ACCOUNT_ID };

  const [traffic, status, backlog, consumers, r2storage, r2ops, d1load, doload] =
    await Promise.all([
      collect(env, 'traffic', async () => {
        const d = await gql(env, Q_WORKER_TRAFFIC, {
          ...varsBase, scriptName, start: hoursAgoIso(48), end: now,
        });
        const groups = d.viewer.accounts[0]?.workersInvocationsAdaptive ?? [];
        // collapse per-hour rows; quantiles kept per hour (max shown in UI)
        const series = {};
        let totals = { requests: 0, errors: 0, cpuTimeUs: 0, requestDuration: 0, responseBodySize: 0 };
        let worst = { cpuP95: 0, cpuP99: 0, durP95: 0, durP99: 0 };
        for (const g of groups) {
          const h = g.dimensions?.datetimeHour;
          if (!h) continue;
          const s = g.sum ?? {};
          const q = g.quantiles ?? {};
          const slot = (series[h] ??= { hour: h, requests: 0, errors: 0, cpuTimeUs: 0 });
          slot.requests += s.requests ?? 0;
          slot.errors += s.errors ?? 0;
          slot.cpuTimeUs += s.cpuTimeUs ?? 0;
          totals.requests += s.requests ?? 0;
          totals.errors += s.errors ?? 0;
          totals.cpuTimeUs += s.cpuTimeUs ?? 0;
          totals.requestDuration += s.requestDuration ?? 0;
          totals.responseBodySize += s.responseBodySize ?? 0;
          worst.cpuP95 = Math.max(worst.cpuP95, q.cpuTimeP95 ?? 0);
          worst.cpuP99 = Math.max(worst.cpuP99, q.cpuTimeP99 ?? 0);
          worst.durP95 = Math.max(worst.durP95, q.durationP95 ?? 0);
          worst.durP99 = Math.max(worst.durP99, q.durationP99 ?? 0);
        }
        return {
          window_hours: 48,
          totals,
          quantiles_worst_hour: worst,
          series: Object.values(series).sort((a, b) => a.hour.localeCompare(b.hour)),
        };
      }),
      collect(env, 'status', async () => {
        const d = await gql(env, Q_WORKER_STATUS, {
          ...varsBase, scriptName, start: hoursAgoIso(24), end: now,
        });
        const groups = d.viewer.accounts[0]?.workersInvocationsAdaptive ?? [];
        const byStatus = {};
        for (const g of groups) {
          const code = String(g.dimensions?.httpResponseStatus ?? '0');
          const slot = (byStatus[code] ??= { requests: 0, errors: 0 });
          slot.requests += g.sum?.requests ?? 0;
          slot.errors += g.sum?.errors ?? 0;
        }
        return { window_hours: 24, by_status: byStatus };
      }),
      collect(env, 'backlog', async () => {
        const d = await gql(env, Q_QUEUE_BACKLOG, {
          ...varsBase, start: hoursAgoIso(24), end: now,
        });
        const groups = d.viewer.accounts[0]?.queueBacklogAdaptiveGroups ?? [];
        const series = {};
        for (const g of groups) {
          const qid = QUEUE_NAMES[g.dimensions?.queueId] ?? g.dimensions?.queueId ?? 'unknown';
          const h = g.dimensions?.datetimeHour;
          if (!h) continue;
          const slot = (series[`${qid}|${h}`] ??= { queue: qid, hour: h, messages: 0, bytes: 0 });
          slot.messages += g.avg?.messages ?? 0;
          slot.bytes += g.avg?.bytes ?? 0;
        }
        return {
          window_hours: 24,
          queues: Object.values(series).sort((a, b) => a.hour.localeCompare(b.hour)),
        };
      }),
      collect(env, 'consumers', async () => {
        const d = await gql(env, Q_QUEUE_CONSUMERS, {
          ...varsBase, start: hoursAgoIso(24), end: now,
        });
        const groups = d.viewer.accounts[0]?.queueConsumerMetricsAdaptiveGroups ?? [];
        const byQueue = {};
        for (const g of groups) {
          const qid = QUEUE_NAMES[g.dimensions?.queueId] ?? g.dimensions?.queueId ?? 'unknown';
          const slot = (byQueue[qid] ??= { queue: qid, samples: 0, concurrency_sum: 0 });
          slot.samples += 1;
          slot.concurrency_sum += g.avg?.concurrency ?? 0;
        }
        return {
          window_hours: 24,
          queues: Object.entries(byQueue).map(([queue, v]) => ({
            queue,
            avg_concurrency: v.samples ? v.concurrency_sum / v.samples : 0,
          })),
        };
      }),
      collect(env, 'r2storage', async () => {
        const d = await gql(env, Q_R2_STORAGE, {
          ...varsBase, start: daysAgoIso(14), end: now,
        });
        const groups = d.viewer.accounts[0]?.r2StorageAdaptiveGroups ?? [];
        // latest sample per bucket + daily series
        const latest = {};
        const daily = {};
        for (const g of groups) {
          const b = g.dimensions?.bucketName ?? 'unknown';
          const day = g.dimensions?.date;
          const m = g.max ?? {};
          const cur = latest[b];
          if (!cur || (g.dimensions?.datetime ?? '') > (cur.datetime ?? '')) {
            latest[b] = {
              bucket: b, datetime: g.dimensions?.datetime,
              payloadSize: m.payloadSize ?? 0, metadataSize: m.metadataSize ?? 0,
              objectCount: m.objectCount ?? 0, uploadCount: m.uploadCount ?? 0,
            };
          }
          if (day) {
            const key = `${b}|${day}`;
            const slot = (daily[key] ??= { bucket: b, date: day, payloadSize: 0, objectCount: 0 });
            slot.payloadSize = Math.max(slot.payloadSize, m.payloadSize ?? 0);
            slot.objectCount = Math.max(slot.objectCount, m.objectCount ?? 0);
          }
        }
        return {
          buckets: Object.values(latest),
          series: Object.values(daily).sort((a, b) => a.date.localeCompare(b.date)),
        };
      }),
      collect(env, 'r2ops', async () => {
        const d = await gql(env, Q_R2_OPS, {
          ...varsBase, start: hoursAgoIso(24), end: now,
        });
        const groups = d.viewer.accounts[0]?.r2OperationsAdaptiveGroups ?? [];
        const byBucketAction = {};
        for (const g of groups) {
          const b = g.dimensions?.bucketName ?? 'unknown';
          const a = g.dimensions?.actionType ?? 'unknown';
          const key = `${b}|${a}`;
          const slot = (byBucketAction[key] ??= { bucket: b, action: a, requests: 0, responseBytes: 0 });
          slot.requests += g.sum?.requests ?? 0;
          slot.responseBytes += g.sum?.responseBytes ?? 0;
        }
        return { window_hours: 24, ops: Object.values(byBucketAction) };
      }),
      collect(env, 'd1load', async () => {
        const d = await gql(env, Q_D1_LOAD, {
          ...varsBase, start: hoursAgoIso(24), end: now,
        });
        const groups = d.viewer.accounts[0]?.d1AnalyticsAdaptiveGroups ?? [];
        const byDb = {};
        for (const g of groups) {
          const dbid = D1_DATABASE_NAMES[g.dimensions?.databaseId] ?? g.dimensions?.databaseId ?? 'unknown';
          const slot = (byDb[dbid] ??= {
            database: dbid, samples: 0, readQueries: 0, writeQueries: 0,
            rowsRead: 0, rowsWritten: 0, batchTimeSum: 0, batchTimeN: 0,
          });
          slot.samples += g.count ?? 1;
          slot.readQueries += g.sum?.readQueries ?? 0;
          slot.writeQueries += g.sum?.writeQueries ?? 0;
          slot.rowsRead += g.sum?.rowsRead ?? 0;
          slot.rowsWritten += g.sum?.rowsWritten ?? 0;
          if (g.avg?.queryBatchTimeMs != null) {
            slot.batchTimeSum += g.avg.queryBatchTimeMs * (g.count ?? 1);
            slot.batchTimeN += g.count ?? 1;
          }
        }
        return {
          window_hours: 24,
          databases: Object.values(byDb).map((v) => ({
            ...v,
            avg_query_batch_ms: v.batchTimeN ? v.batchTimeSum / v.batchTimeN : null,
          })),
        };
      }),
      collect(env, 'doload', async () => {
        const d = await gql(env, Q_DO_LOAD, {
          ...varsBase, start: hoursAgoIso(24), end: now,
        });
        const groups = d.viewer.accounts[0]?.durableObjectsInvocationsAdaptiveGroups ?? [];
        const byName = {};
        for (const g of groups) {
          const name = g.dimensions?.name ?? g.dimensions?.scriptName ?? 'unknown';
          const slot = (byName[name] ??= {
            object: name, requests: 0, errors: 0, wallTime: 0,
            cpuP50: 0, cpuP99: 0,
          });
          slot.requests += g.sum?.requests ?? 0;
          slot.errors += g.sum?.errors ?? 0;
          slot.wallTime += g.sum?.wallTime ?? 0;
          slot.cpuP50 = Math.max(slot.cpuP50, g.quantiles?.cpuTimeP50 ?? 0);
          slot.cpuP99 = Math.max(slot.cpuP99, g.quantiles?.cpuTimeP99 ?? 0);
        }
        return { window_hours: 24, objects: Object.values(byName) };
      }),
    ]);

  return {
    generated_at: now,
    account_tag: env.CF_ACCOUNT_ID,
    script_name: scriptName,
    sections: { traffic, status, backlog, consumers, r2storage, r2ops, d1load, doload },
  };
}
