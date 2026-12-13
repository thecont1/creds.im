// opman sits on the public apex domain behind a Cloudflare Access
// self-hosted application (creds.im/opman*). Access terminates auth at the
// edge and forwards a signed Cf-Access-Jwt-Assertion header to the origin.
//
// The header's presence alone is not sufficient: Pages preview deployments
// (*.pages.dev) sit outside the Access application's coverage, so the JWT
// itself is verified against the team domain's certs (signature, aud, exp).
// This middleware is the only auth layer on non-custom domains.

import { error } from './_lib/http.js';
import { verifyAccessJwt } from './_lib/access.js';

export async function onRequest(context) {
  const { CF_ACCESS_TEAM, CF_ACCESS_AUD } = context.env;
  const jwt = context.request.headers.get('cf-access-jwt-assertion');
  if (!CF_ACCESS_TEAM || !CF_ACCESS_AUD || !jwt) {
    return error('opman requires Cloudflare Access authentication', 403);
  }
  try {
    const ok = await verifyAccessJwt(jwt, CF_ACCESS_TEAM, CF_ACCESS_AUD);
    if (!ok) return error('invalid access token', 403);
  } catch {
    return error('access verification unavailable', 403);
  }
  return context.next();
}
