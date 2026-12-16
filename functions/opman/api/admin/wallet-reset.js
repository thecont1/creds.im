// POST /opman/api/admin/wallet-reset — owner-only ledger wipe, forwarded
// to the creds-billing admin route with the shared secret attached. The
// opman _middleware has already authenticated the operator via Cloudflare
// Access by the time this runs, so this function is the privilege boundary
// between "the owner, proven by Access" and "the billing worker, proven by
// the shared secret". The secret never appears in browser-facing traffic:
// the browser talks only to this function, the secret travels only between
// this function and the billing worker over TLS.

import { json, error } from '../../_lib/http.js';

export async function onRequestPost(context) {
  const { ADMIN_SECRET, BILLING_BASE_URL } = context.env;
  if (!ADMIN_SECRET) {
    return error('ADMIN_SECRET is not configured on the Pages project', 503);
  }
  const base = (BILLING_BASE_URL || 'https://billing.creds.im').replace(/\/+$/, '');
  const body = await context.request.json().catch(() => ({}));
  if (!body || (typeof body.accountId !== 'string' && body.all !== true)) {
    return error('provide accountId or all:true', 422);
  }

  let upstream;
  try {
    upstream = await fetch(`${base}/v1/admin/wallet-reset`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-admin-key': ADMIN_SECRET,
      },
      body: JSON.stringify(body),
    });
  } catch {
    return error('billing worker unreachable', 502);
  }
  const payload = await upstream.json().catch(() => null);
  if (!payload) return error(`billing worker returned HTTP ${upstream.status} with no JSON body`, 502);
  return json(payload, upstream.status);
}
