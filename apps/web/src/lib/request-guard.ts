const SAFE_API_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function normalizedHostname(value: string): string | null {
  if (value === '::1') return '::1';
  try {
    const url = new URL(value.includes('://') ? value : `http://${value}`);
    if (
      url.username ||
      url.password ||
      url.pathname !== '/' ||
      url.search ||
      url.hash
    )
      return null;
    return url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  } catch {
    return null;
  }
}

export function isAllowedHostname(
  hostname: string,
  publicUrl = process.env.AYC_PUBLIC_URL,
): boolean {
  const normalized = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!normalized) return false;
  if (
    normalized === 'localhost' ||
    normalized === '127.0.0.1' ||
    normalized === '::1' ||
    normalized.endsWith('.ts.net')
  )
    return true;
  if (!publicUrl) return false;
  try {
    return (
      normalized ===
      new URL(publicUrl).hostname.replace(/^\[|\]$/g, '').toLowerCase()
    );
  } catch {
    return false;
  }
}

export function isAllowedHostHeader(
  host: string | null,
  publicUrl = process.env.AYC_PUBLIC_URL,
): boolean {
  if (!host || host.includes('://')) return false;
  const hostname = normalizedHostname(host);
  return hostname !== null && isAllowedHostname(hostname, publicUrl);
}

function hostPort(
  value: string,
): { hostname: string; port: string | null } | null {
  if (value.includes('://')) return null;
  let parsed: URL;
  try {
    parsed = new URL(`http://${value}`);
  } catch {
    return null;
  }
  if (
    parsed.username ||
    parsed.password ||
    parsed.pathname !== '/' ||
    parsed.search ||
    parsed.hash
  )
    return null;

  // URL.port normalizes :80 away for this temporary HTTP URL. Read the raw port
  // separately so it can be normalized against the Origin's actual scheme.
  let rawPort: string | null = null;
  if (value.startsWith('[')) {
    const bracket = value.indexOf(']');
    if (bracket < 0) return null;
    const suffix = value.slice(bracket + 1);
    if (suffix) {
      if (!suffix.startsWith(':')) return null;
      rawPort = suffix.slice(1);
    }
  } else {
    const colon = value.lastIndexOf(':');
    if (colon >= 0) rawPort = value.slice(colon + 1);
  }
  if (rawPort !== null && (!/^\d+$/.test(rawPort) || Number(rawPort) > 65535))
    return null;
  return {
    hostname: parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase(),
    port: rawPort === null ? null : String(Number(rawPort)),
  };
}

function originMatchesHost(origin: URL, host: string | null): boolean {
  if (!host) return false;
  const parsedHost = hostPort(host);
  if (
    !parsedHost ||
    parsedHost.hostname !==
      origin.hostname.replace(/^\[|\]$/g, '').toLowerCase()
  )
    return false;
  const defaultPort = origin.protocol === 'https:' ? '443' : '80';
  const hostPortValue =
    parsedHost.port === defaultPort ? null : parsedHost.port;
  return hostPortValue === (origin.port || null);
}

export function apiRequestFailure(
  method: string,
  pathname: string,
  headers: Headers,
  host: string | null,
  publicUrl?: string,
): 403 | 415 | null {
  if (
    !pathname.startsWith('/api/') ||
    SAFE_API_METHODS.has(method.toUpperCase())
  )
    return null;

  const fetchSite = headers.get('sec-fetch-site');
  if (
    fetchSite !== null &&
    !['same-origin', 'none'].includes(fetchSite.trim().toLowerCase())
  )
    return 403;

  const origin = headers.get('origin');
  if (origin !== null) {
    if (origin.trim().toLowerCase() === 'null') return 403;
    let parsedOrigin: URL;
    try {
      parsedOrigin = new URL(origin);
      if (!['http:', 'https:'].includes(parsedOrigin.protocol)) return 403;
    } catch {
      return 403;
    }
    if (!isAllowedHostname(parsedOrigin.hostname, publicUrl)) return 403;
    if (!originMatchesHost(parsedOrigin, host)) return 403;
  }

  const mediaType = (headers.get('content-type') ?? '')
    .split(';', 1)[0]
    .trim()
    .toLowerCase();
  if (mediaType !== 'application/json') return 415;
  return null;
}
