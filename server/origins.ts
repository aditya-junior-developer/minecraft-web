import type { IncomingMessage, ServerResponse } from 'node:http';

const DEVELOPMENT_ORIGINS = new Set([
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:3001',
  'http://127.0.0.1:3001',
]);

export function normalizeOrigin(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function parseAllowedOrigins(value = process.env.CORS_ORIGINS ?? ''): string[] {
  return [...new Set(value.split(',').map((entry) => normalizeOrigin(entry.trim())).filter((origin): origin is string => Boolean(origin)))];
}

function firstHeader(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0]?.split(',')[0].trim() : value?.split(',')[0].trim();
}

export function isSameOrigin(request: IncomingMessage, origin: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  const forwardedProtocol = firstHeader(request.headers['x-forwarded-proto']);
  const protocol = forwardedProtocol ? `${forwardedProtocol}:` : parsed.protocol;
  const hosts = [firstHeader(request.headers['x-forwarded-host']), request.headers.host].filter((host): host is string => Boolean(host));
  return hosts.some((host) => `${protocol}//${host}` === parsed.origin);
}

export function isOriginAllowed(
  request: IncomingMessage,
  origin: string,
  allowedOrigins: ReadonlySet<string>,
  production: boolean,
): boolean {
  if (isSameOrigin(request, origin)) return true;
  if (!production && DEVELOPMENT_ORIGINS.has(origin)) return true;
  return allowedOrigins.has(origin);
}

export function isRequestOriginAllowed(
  request: IncomingMessage,
  allowedOrigins: ReadonlySet<string>,
  production: boolean,
): boolean {
  const origin = request.headers.origin;
  if (!origin) return true;
  const normalized = normalizeOrigin(origin);
  return normalized !== null && isOriginAllowed(request, normalized, allowedOrigins, production);
}

/** Returns false for an untrusted cross-origin request and adds credentialed CORS headers otherwise. */
export function prepareCors(
  request: IncomingMessage,
  response: ServerResponse,
  allowedOrigins: ReadonlySet<string>,
  production: boolean,
): boolean {
  response.setHeader('Vary', 'Origin');
  if (!isRequestOriginAllowed(request, allowedOrigins, production)) return false;
  const origin = request.headers.origin ? normalizeOrigin(request.headers.origin) : null;
  if (origin) {
    response.setHeader('Access-Control-Allow-Origin', origin);
    response.setHeader('Access-Control-Allow-Credentials', 'true');
  }
  return true;
}

export function isCrossSiteRequest(request: IncomingMessage): boolean {
  const origin = request.headers.origin;
  if (origin && !isSameOrigin(request, origin)) return true;
  return request.headers['sec-fetch-site'] === 'cross-site';
}
