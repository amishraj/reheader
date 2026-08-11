// Translates ReHeader state into chrome.declarativeNetRequest dynamic rules.
// Pure functions — no chrome.* usage — so this module is unit-testable in Node.

import { RESOURCE_TYPES } from './data.js';

/**
 * Build DNR rules from extension state.
 *
 * @param {object} state - { profiles, paused }
 * @param {Set<string>} [invalidRegexes] - regex sources known to be unsupported
 *   by RE2 (pre-validated by the caller via chrome.declarativeNetRequest
 *   .isRegexSupported). Rules relying on them are skipped and reported.
 * @returns {{ rules: object[], errors: string[], activeCount: number }}
 */
export function buildRules(state, invalidRegexes = new Set()) {
  const rules = [];
  const errors = [];
  let activeCount = 0;
  let nextId = 1;

  if (!state || state.paused) return { rules, errors, activeCount };

  (state.profiles || []).forEach((profile, index) => {
    if (!profile.enabled) return;

    // Priority bands keep one profile's exclude filters from suppressing its
    // own rules only. DNR "allow" suppresses modifyHeaders/redirect rules of
    // equal or LOWER priority, so a later profile's exclude also exempts
    // earlier profiles on matching URLs — acceptable edge case, documented.
    const priority = index + 1;

    const requestHeaders = headerActions(profile.headers);
    const responseHeaders = headerActions(profile.respHeaders);

    const includeDeclared = (profile.filters || []).some(
      (f) => f.enabled && f.type === 'include' && f.value,
    );
    const includeFilters = activeFilters(profile, 'include', invalidRegexes, errors);
    const excludeFilters = activeFilters(profile, 'exclude', invalidRegexes, errors);
    const resourceTypes = resourceTypesFor(profile);

    // One modifyHeaders rule per include filter (conditions AND together, so
    // OR across patterns requires one rule each). No include filters → one
    // match-everything rule. If the user declared include filters but every
    // one is invalid, emit nothing — never silently widen to all URLs.
    if ((requestHeaders.length || responseHeaders.length) &&
        !(includeDeclared && !includeFilters.length)) {
      const action = { type: 'modifyHeaders' };
      if (requestHeaders.length) action.requestHeaders = requestHeaders;
      if (responseHeaders.length) action.responseHeaders = responseHeaders;

      const conditions = includeFilters.length
        ? includeFilters.map((f) => baseCondition(resourceTypes, f.value))
        : [baseCondition(resourceTypes)];

      for (const condition of conditions) {
        rules.push({ id: nextId++, priority, action, condition });
      }
      activeCount += requestHeaders.length + responseHeaders.length;
    }

    for (const redirect of profile.redirects || []) {
      if (!redirect.enabled || !redirect.from || !redirect.to) continue;
      if (invalidRegexes.has(redirect.from)) {
        errors.push(`Unsupported redirect pattern: ${redirect.from}`);
        continue;
      }
      rules.push({
        id: nextId++,
        priority,
        action: {
          type: 'redirect',
          redirect: { regexSubstitution: redirect.to },
        },
        condition: baseCondition(resourceTypes, redirect.from),
      });
      activeCount += 1;
    }

    for (const filter of excludeFilters) {
      rules.push({
        id: nextId++,
        priority,
        action: { type: 'allow' },
        condition: baseCondition(undefined, filter.value),
      });
    }
  });

  return { rules, errors, activeCount };
}

/** Map header rows to DNR header operations. Empty value ⇒ remove header. */
function headerActions(rows) {
  const out = [];
  for (const row of rows || []) {
    if (!row.enabled) continue;
    const name = (row.name || '').trim();
    if (!name || !isValidHeaderName(name)) continue;
    if ((row.value ?? '') === '') {
      out.push({ header: name, operation: 'remove' });
    } else {
      out.push({ header: name, operation: 'set', value: row.value });
    }
  }
  return out;
}

function activeFilters(profile, type, invalidRegexes, errors) {
  const out = [];
  for (const f of profile.filters || []) {
    if (!f.enabled || f.type !== type || !f.value) continue;
    if (invalidRegexes.has(f.value)) {
      errors.push(`Unsupported ${type} URL pattern: ${f.value}`);
      continue;
    }
    out.push(f);
  }
  return out;
}

function resourceTypesFor(profile) {
  const types = new Set();
  for (const f of profile.filters || []) {
    if (!f.enabled || f.type !== 'types' || !f.value) continue;
    for (const t of String(f.value).split(',')) {
      const trimmed = t.trim();
      if (trimmed) types.add(trimmed);
    }
  }
  return types.size ? [...types] : undefined;
}

function baseCondition(resourceTypes, regexFilter) {
  const condition = {};
  if (regexFilter) condition.regexFilter = regexFilter;
  // A condition without resourceTypes matches every type EXCEPT main_frame,
  // so top-level navigations would silently miss modifications. Always list
  // the types explicitly, defaulting to all of them.
  condition.resourceTypes = resourceTypes || [...RESOURCE_TYPES];
  return condition;
}

// RFC 7230 token characters — what Chrome accepts as a header name.
const HEADER_NAME_RE = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

export function isValidHeaderName(name) {
  return HEADER_NAME_RE.test(name);
}

/** Collect every regex source in the state so callers can pre-validate. */
export function collectRegexes(state) {
  const regexes = new Set();
  for (const profile of state?.profiles || []) {
    if (!profile.enabled) continue;
    for (const f of profile.filters || []) {
      if (f.enabled && f.value && (f.type === 'include' || f.type === 'exclude')) {
        regexes.add(f.value);
      }
    }
    for (const r of profile.redirects || []) {
      if (r.enabled && r.from) regexes.add(r.from);
    }
  }
  return [...regexes];
}

/**
 * Import profiles from a parsed JSON export. Accepts both ReHeader's native
 * format and ModHeader's, so existing ModHeader users can migrate.
 * Returns an array of ReHeader profiles (possibly empty).
 */
export function importProfiles(data, makeId) {
  const list = Array.isArray(data) ? data : [data];
  const out = [];
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    const profile = raw.profiles ? null : raw; // guard: full-state exports
    const candidates = raw.profiles || [profile];
    for (const p of candidates) {
      if (!p || typeof p !== 'object') continue;
      out.push(normalizeProfile(p, makeId));
    }
  }
  return out;
}

function normalizeProfile(p, makeId) {
  const headers = (p.headers || []).map((h) => normalizeHeader(h, makeId));
  const respHeaders = (p.respHeaders || []).map((h) => normalizeHeader(h, makeId));

  // ModHeader: urlReplacements [{enabled, name, value}] where name is the
  // regex and value the replacement. ReHeader: redirects [{from, to}].
  const redirects = (p.redirects || p.urlReplacements || []).map((r) => ({
    id: makeId(),
    enabled: r.enabled !== false,
    from: r.from ?? r.name ?? '',
    to: r.to ?? r.value ?? '',
  }));

  // ModHeader filters: {type: 'urls'|'excludeUrls'|'types', urlRegex,
  // resourceType: []}. ReHeader: {type: 'include'|'exclude'|'types', value}.
  const filters = (p.filters || [])
    .map((f) => {
      const type =
        f.type === 'urls' ? 'include'
        : f.type === 'excludeUrls' ? 'exclude'
        : f.type === 'types' ? 'types'
        : f.type;
      if (!['include', 'exclude', 'types'].includes(type)) return null;
      const value =
        f.value ??
        f.urlRegex ??
        (Array.isArray(f.resourceType) ? f.resourceType.join(',') : '');
      return { id: makeId(), enabled: f.enabled !== false, type, value };
    })
    .filter(Boolean);

  return {
    id: makeId(),
    title: p.title || p.shortTitle || 'Imported profile',
    color: p.color || p.backgroundColor || '#6d5ef2',
    enabled: true,
    headers,
    respHeaders,
    redirects,
    filters,
  };
}

function normalizeHeader(h, makeId) {
  return {
    id: makeId(),
    enabled: h.enabled !== false,
    name: h.name || '',
    value: h.value || '',
    comment: h.comment || '',
  };
}
