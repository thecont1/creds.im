// GET /opman/api/analytics — Cloudflare GraphQL Analytics sections for the
// whole account: worker traffic, queue backlog/consumers, R2 storage+ops,
// D1 load, Durable Objects. Each section degrades independently.

import { json, error } from '../_lib/http.js';
import { collectAnalytics } from '../_lib/gql.js';

export async function onRequestGet(context) {
  const { CF_ANALYTICS_TOKEN, CF_ACCOUNT_ID } = context.env;
  if (!CF_ANALYTICS_TOKEN || !CF_ACCOUNT_ID) {
    return error('analytics not configured (CF_ANALYTICS_TOKEN / CF_ACCOUNT_ID)', 503);
  }
  try {
    const data = await collectAnalytics(context.env);
    return json(data);
  } catch (e) {
    return error(`analytics failed: ${e?.message || e}`, 502);
  }
}
