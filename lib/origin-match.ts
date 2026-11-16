// A project's allowed-URL list (projects.url): comma-separated entries that
// decide which project a widget submission belongs to. This module owns the
// entry format — parsing, save-time normalization/validation, and matching.
// Pure (no DB) so it can be unit-tested — see scripts/test-origin-match.ts.
//
// Supported entry forms (scheme optional, case-insensitive, trailing slash ignored):
//   example.com              exact host
//   https://example.com/app  path prefix — matches example.com/app/... ('/' boundary required)
//   *.example.com            any subdomain at any depth: a.example.com, a.b.example.com
//                            NOT the bare apex example.com — list it separately if needed
//   *.example.com:8080       same, but the port must match (no port = any port)
//
// Like exact entries, wildcards ignore the scheme: the save path stores every
// entry with https:// prefixed, so honoring it would silently make wildcards
// https-only. Wildcards also ignore any path part — they authorize whole subdomains.
//
// When several projects match, an exact/path entry beats any wildcard, and a
// longer wildcard suffix beats a shorter one (see matchScore).

const WILDCARD_PREFIX = '*.';
const DEFAULT_PORTS: Record<string, string> = { 'https:': '443', 'http:': '80' };

const normalize = (value: string) => value.trim().replace(/\/$/, '').toLowerCase();
const stripScheme = (value: string) => value.replace(/^https?:\/\//, '');
const hostPartOf = (entry: string) => stripScheme(normalize(entry)).split('/')[0];
const isWildcard = (entry: string) => hostPartOf(entry).startsWith(WILDCARD_PREFIX);
const splitList = (list: string | null | undefined) =>
  (list || '').split(',').map((e) => e.trim()).filter(Boolean);

function parseUrl(value: string): URL | null {
  try {
    return new URL(/^https?:\/\//.test(value) ? value : `https://${value}`);
  } catch {
    return null;
  }
}

// Parse "*.example.com[:port]" → punycode suffix + optional port, or an error.
// The suffix must have 2+ labels so "*.com" can't authorize a whole TLD
// (except *.localhost, a common local-dev pattern).
function parseWildcard(entry: string): { suffix: string; port?: string } | { error: string } {
  const hostPart = hostPartOf(entry);
  const [rawSuffix, port] = hostPart.slice(WILDCARD_PREFIX.length).split(':');
  const parsed = rawSuffix && !rawSuffix.includes('*') ? parseUrl(rawSuffix) : null;
  if (!parsed || parsed.hostname !== parsed.hostname.replace(/\.$/, '')) {
    return { error: `"${entry}" — wildcards must look like *.example.com` };
  }
  if (parsed.hostname.split('.').length < 2 && parsed.hostname !== 'localhost') {
    return { error: `"${entry}" — too broad; use at least *.example.com` };
  }
  if (port !== undefined && !/^\d+$/.test(port)) {
    return { error: `"${entry}" — invalid port` };
  }
  return { suffix: parsed.hostname, port };
}

// Why an entry can't be saved, or null if it's fine.
export function entryError(entry: string): string | null {
  const hostPart = hostPartOf(entry);
  if (!hostPart.includes('*')) return null;
  if (!hostPart.startsWith(WILDCARD_PREFIX)) {
    return `"${entry}" — a * is only allowed at the start, as in *.example.com`;
  }
  const result = parseWildcard(entry);
  return 'error' in result ? result.error : null;
}

// Save-time normalization shared by project create + update: trim, strip
// trailing slash, prefix https:// when no scheme, and reject malformed wildcards.
export function normalizeUrlList(raw: string): { url: string } | { error: string } {
  const entries = splitList(raw).map((e) => {
    const trimmed = e.replace(/\/$/, '');
    return /^https?:\/\//.test(trimmed) ? trimmed : 'https://' + trimmed;
  });
  for (const entry of entries) {
    const error = entryError(entry);
    if (error) return { error };
  }
  return { url: entries.join(', ') };
}

function wildcardMatches(entry: string, origin: URL): boolean {
  const result = parseWildcard(entry);
  if ('error' in result) return false;
  const originPort = origin.port || DEFAULT_PORTS[origin.protocol];
  if (result.port !== undefined && originPort !== result.port) return false;
  return origin.hostname.endsWith(`.${result.suffix}`);
}

// Prefix matches require a '/' boundary so example.com never matches example.com.evil.io
function exactMatches(rawEntry: string, origin: string): boolean {
  const entry = normalize(rawEntry);
  return (
    entry === origin ||
    stripScheme(entry) === stripScheme(origin) ||
    origin.startsWith(entry + '/') ||
    entry.startsWith(origin + '/')
  );
}

export function originMatchesEntry(entry: string, rawOrigin: string): boolean {
  return matchScore(entry, rawOrigin) > 0;
}

// 0 = no match. Exact/path entries outrank every wildcard; among wildcards the
// longer (more specific) suffix wins.
const EXACT_SCORE = Number.MAX_SAFE_INTEGER;
export function matchScore(list: string | null | undefined, rawOrigin: string): number {
  const origin = normalize(rawOrigin);
  if (!origin) return 0;
  const parsedOrigin = parseUrl(origin);
  let best = 0;
  for (const entry of splitList(list)) {
    if (!isWildcard(entry)) {
      if (exactMatches(entry, origin)) return EXACT_SCORE;
    } else if (parsedOrigin && wildcardMatches(entry, parsedOrigin)) {
      best = Math.max(best, hostPartOf(entry).length);
    }
  }
  return best;
}

export function originMatchesList(list: string | null | undefined, origin: string): boolean {
  return matchScore(list, origin) > 0;
}

// Pick the most specific matching item (e.g. project) for an origin, or null.
export function bestOriginMatch<T extends { url?: string | null }>(items: T[], origin: string): T | null {
  let best: T | null = null;
  let bestScore = 0;
  for (const item of items) {
    const score = matchScore(item.url, origin);
    if (score > bestScore) [best, bestScore] = [item, score];
  }
  return best;
}

// First entry a browser can actually load (skips wildcards) — e.g. for the
// capture page's iframe. '' when the list has none.
export function firstLoadableUrl(list: string | null | undefined): string {
  return splitList(list).find((e) => !isWildcard(e)) || '';
}
