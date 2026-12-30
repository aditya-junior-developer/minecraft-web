const configuredServerUrl = (import.meta.env.VITE_SERVER_URL as string | undefined)?.trim();

function normalizeServerOrigin(value: string): string {
  const url = new URL(value);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error('VITE_SERVER_URL must use an HTTP or HTTPS URL');
  }
  if (url.pathname !== '/' || url.search || url.hash) {
    throw new Error('VITE_SERVER_URL must contain only the backend origin, without a path or query');
  }
  return url.origin;
}

/** Public backend origin for a split static-frontend deployment. */
export const serverOrigin = configuredServerUrl ? normalizeServerOrigin(configuredServerUrl) : null;

export function apiUrl(path: string): string {
  return serverOrigin ? `${serverOrigin}${path}` : path;
}

export function webSocketUrl(worldId: string): string {
  const url = new URL(serverOrigin ?? window.location.origin);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.pathname = '/ws';
  url.search = `?world=${encodeURIComponent(worldId)}`;
  url.hash = '';
  return url.toString();
}
