// opman sits on the public apex domain behind a Cloudflare Access
// self-hosted application (creds.im/opman*). Access terminates auth at the
// edge and forwards a signed Cf-Access-Jwt-Assertion header to the origin.
// This middleware is defense in depth: if a future route escapes the Access
// app's path coverage, these functions still refuse to serve.

import { error } from './_lib/http.js';

export async function onRequest(context) {
  const jwt = context.request.headers.get('cf-access-jwt-assertion');
  if (!jwt) {
    return error('opman requires Cloudflare Access authentication', 403);
  }
  return context.next();
}
