// Cloudflare Access JWT validation for opman.
//
// The creds.im/opman surface must not trust the mere presence of
// cf-access-jwt-assertion: Pages preview deployments (*.pages.dev) are not
// covered by the Access application, so a forged header would otherwise
// read ops data. This verifies the RS256 signature against the team
// domain's published certs and checks aud + exp.
//
// env.CF_ACCESS_TEAM — team domain host, e.g. "abc123.cloudflareaccess.com"
// env.CF_ACCESS_AUD  — the Access application's AUD tag

const CERTS_TTL_MS = 60 * 60 * 1000;
let certCache = { keys: null, at: 0 };

async function getCerts(teamDomain) {
  if (certCache.keys && Date.now() - certCache.at < CERTS_TTL_MS) return certCache.keys;
  const res = await fetch(`https://${teamDomain}/cdn-cgi/access/certs`);
  if (!res.ok) throw new Error(`access certs: HTTP ${res.status}`);
  const body = await res.json();
  certCache = { keys: body.keys ?? [], at: Date.now() };
  return certCache.keys;
}

function b64urlToBytes(s) {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function decodeJson(segment) {
  return JSON.parse(new TextDecoder().decode(b64urlToBytes(segment)));
}

export async function verifyAccessJwt(token, teamDomain, aud, keysOverride = null) {
  const parts = String(token).split('.');
  if (parts.length !== 3) return false;
  const [h, p, s] = parts;

  let header, payload;
  try {
    header = decodeJson(h);
    payload = decodeJson(p);
  } catch {
    return false;
  }
  if (header.alg !== 'RS256' || !header.kid) return false;

  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.exp != null && payload.exp < nowSec) return false;
  if (payload.nbf != null && payload.nbf > nowSec) return false;
  const auds = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!auds.includes(aud)) return false;

  const keys = keysOverride ?? (await getCerts(teamDomain));
  const jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) return false;

  const key = await crypto.subtle.importKey(
    'jwk', jwk,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false, ['verify'],
  );
  return crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5', key,
    b64urlToBytes(s),
    new TextEncoder().encode(`${h}.${p}`),
  );
}
