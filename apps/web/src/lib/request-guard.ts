const SAFE_API_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function normalizedHostname(value: string): string | null {
  if (value === '::1') return '::1';
  try {
    const url = new URL(value.includes('://') ? value : `http://${value}`);
    if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null;
    return url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  } catch {
    return null;
  }
}

export function isAllowedHostname(hostname: string, publicUrl = process.env.AYC_PUBLIC_URL): boolean {
  const normalized = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!normalized) return false;
  if (normalized === 'localhost' || normalized === '127.0.0.1' || normalized === '::1' || normalized.endsWith('.ts.net')) return true;
  if (!publicUrl) return false;
  try {
    return normalized === new URL(publicUrl).hostname.replace(/^\[|\]$/g, '').toLowerCase();
  } catch {
    return false;
  }
}

export function isAllowedHostHeader(host: string | null, publicUrl = process.env.AYC_PUBLIC_URL): boolean {
  if (!host || host.includes('://')) return false;
  const hostname = normalizedHostname(host);
  return hostname !== null && isAllowedHostname(hostname, publicUrl);
}

export function apiRequestFailure(method: string, pathname: string, headers: Headers, publicUrl?: string): 403 | 415 | null {
  if (!pathname.startsWith('/api/') || SAFE_API_METHODS.has(method.toUpperCase())) return null;

  const fetchSite = headers.get('sec-fetch-site');
  if (fetchSite !== null && !['same-origin', 'none'].includes(fetchSite.trim().toLowerCase())) return 403;

  const origin = headers.get('origin');
  if (origin !== null) {
    if (origin.trim().toLowerCase() === 'null') return 403;
    let originHost: string;
    try {
      const parsed = new URL(origin);
      if (!['http:', 'https:'].includes(parsed.protocol)) return 403;
      originHost = parsed.hostname;
    } catch {
      return 403;
    }
    if (!isAllowedHostname(originHost, publicUrl)) return 403;
  }

  const mediaType = (headers.get('content-type') ?? '').split(';', 1)[0].trim().toLowerCase();
  if (mediaType !== 'application/json') return 415;
  return null;
}
