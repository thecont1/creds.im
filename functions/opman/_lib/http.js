// Shared HTTP helpers for opman Pages Functions.

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

export function error(message, status = 500, extra = {}) {
  return json({ ok: false, error: message, ...extra }, status);
}

export function isoHoursAgo(hours) {
  return new Date(Date.now() - hours * 3600_000).toISOString();
}

export function isoDaysAgo(days) {
  return new Date(Date.now() - days * 86400_000).toISOString();
}

export function currentMonth() {
  return new Date().toISOString().slice(0, 7);
}

export function fmtBytes(n) {
  if (n == null) return null;
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
  let v = n, i = 0;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(v >= 100 || i === 0 ? 0 : 1)} ${units[i]}`;
}

export function fmtNum(n) {
  if (n == null) return '—';
  return n.toLocaleString('en-US');
}
