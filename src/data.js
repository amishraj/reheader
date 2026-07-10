// Shared constants for ReHeader.

export const PROFILE_COLORS = [
  '#6d5ef2', '#0ea5e9', '#10b981', '#f59e0b',
  '#ef4444', '#ec4899', '#8b5cf6', '#14b8a6',
];

// Resource types supported by declarativeNetRequest rule conditions.
export const RESOURCE_TYPES = [
  'main_frame', 'sub_frame', 'stylesheet', 'script', 'image', 'font',
  'object', 'xmlhttprequest', 'ping', 'csp_report', 'media', 'websocket',
  'webtransport', 'webbundle', 'other',
];

export const FILTER_TYPES = {
  include: 'URL matches (regex)',
  exclude: 'URL does not match (regex)',
  types: 'Resource types',
};

// Common header names offered by the popup's autocomplete.
export const KNOWN_HEADERS = [
  'Accept', 'Accept-Charset', 'Accept-Encoding', 'Accept-Language',
  'Access-Control-Allow-Credentials', 'Access-Control-Allow-Headers',
  'Access-Control-Allow-Methods', 'Access-Control-Allow-Origin',
  'Access-Control-Expose-Headers', 'Access-Control-Max-Age',
  'Authorization', 'Cache-Control', 'Clear-Site-Data', 'Connection',
  'Content-Disposition', 'Content-Encoding', 'Content-Language',
  'Content-Length', 'Content-Security-Policy',
  'Content-Security-Policy-Report-Only', 'Content-Type', 'Cookie',
  'Cross-Origin-Embedder-Policy', 'Cross-Origin-Opener-Policy',
  'Cross-Origin-Resource-Policy', 'Date', 'DNT', 'ETag', 'Expect',
  'Expires', 'Forwarded', 'From', 'Host', 'If-Match', 'If-Modified-Since',
  'If-None-Match', 'If-Range', 'If-Unmodified-Since', 'Last-Modified',
  'Location', 'Origin', 'Permissions-Policy', 'Pragma', 'Proxy-Authorization',
  'Range', 'Referer', 'Referrer-Policy', 'Retry-After', 'Save-Data',
  'Sec-CH-UA', 'Sec-CH-UA-Mobile', 'Sec-CH-UA-Platform', 'Sec-Fetch-Dest',
  'Sec-Fetch-Mode', 'Sec-Fetch-Site', 'Server', 'Set-Cookie',
  'Strict-Transport-Security', 'TE', 'Timing-Allow-Origin', 'Trailer',
  'Transfer-Encoding', 'Upgrade-Insecure-Requests', 'User-Agent', 'Vary',
  'Via', 'WWW-Authenticate', 'X-Api-Key', 'X-Content-Type-Options',
  'X-Correlation-ID', 'X-Forwarded-For', 'X-Forwarded-Host',
  'X-Forwarded-Proto', 'X-Frame-Options', 'X-Real-IP', 'X-Request-ID',
  'X-XSS-Protection',
];

export function uid() {
  return Math.random().toString(36).slice(2, 10);
}

export function newHeader() {
  return { id: uid(), enabled: true, name: '', value: '', comment: '' };
}

export function newRedirect() {
  return { id: uid(), enabled: true, from: '', to: '' };
}

export function newFilter(type = 'include') {
  return { id: uid(), enabled: true, type, value: '' };
}

export function newProfile(index = 0) {
  return {
    id: uid(),
    title: `Profile ${index + 1}`,
    color: PROFILE_COLORS[index % PROFILE_COLORS.length],
    enabled: true,
    headers: [newHeader()],
    respHeaders: [],
    redirects: [],
    filters: [],
  };
}

export function defaultState() {
  return {
    profiles: [newProfile(0)],
    selectedProfile: 0,
    paused: false,
    theme: 'auto',
  };
}
