import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRules, collectRegexes, importProfiles, isValidHeaderName } from '../src/rules.js';
import { RESOURCE_TYPES } from '../src/data.js';

let n = 0;
const makeId = () => `id${n++}`;

const header = (name, value, enabled = true) => ({ id: makeId(), enabled, name, value, comment: '' });

function state(overrides = {}) {
  return {
    paused: false,
    selectedProfile: 0,
    profiles: [{
      id: 'p1', title: 'Test', color: '#fff', enabled: true,
      headers: [], respHeaders: [], redirects: [], filters: [],
      ...overrides,
    }],
  };
}

test('set and remove request headers', () => {
  const s = state({ headers: [header('X-Api-Key', 'abc'), header('Referer', '')] });
  const { rules, activeCount } = buildRules(s);
  assert.equal(rules.length, 1);
  assert.equal(activeCount, 2);
  assert.deepEqual(rules[0].action.requestHeaders, [
    { header: 'X-Api-Key', operation: 'set', value: 'abc' },
    { header: 'Referer', operation: 'remove' },
  ]);
  assert.deepEqual(rules[0].condition, { resourceTypes: RESOURCE_TYPES });
});

test('rules apply to main_frame by default (regression: DNR omits main_frame when resourceTypes is unset)', () => {
  const s = state({
    headers: [header('X-A', '1')],
    respHeaders: [header('X-B', '2')],
    redirects: [{ id: 'r1', enabled: true, from: 'https://a/(.*)', to: 'https://b/\\1' }],
    filters: [{ id: 'f1', enabled: true, type: 'exclude', value: '\\.png$' }],
  });
  const { rules } = buildRules(s);
  assert.ok(rules.length >= 3);
  for (const rule of rules) {
    assert.ok(rule.condition.resourceTypes.includes('main_frame'),
      `${rule.action.type} rule must match main_frame`);
  }
});

test('response headers included alongside request headers', () => {
  const s = state({
    headers: [header('A', '1')],
    respHeaders: [header('Access-Control-Allow-Origin', '*')],
  });
  const { rules } = buildRules(s);
  assert.equal(rules.length, 1);
  assert.equal(rules[0].action.responseHeaders[0].header, 'Access-Control-Allow-Origin');
});

test('disabled rows, blank names, and invalid names are skipped', () => {
  const s = state({
    headers: [header('X-A', '1', false), header('', 'x'), header('bad name', 'x'), header('  ', 'x')],
  });
  const { rules, activeCount } = buildRules(s);
  assert.equal(rules.length, 0);
  assert.equal(activeCount, 0);
});

test('paused state produces no rules', () => {
  const s = state({ headers: [header('X-A', '1')] });
  s.paused = true;
  assert.equal(buildRules(s).rules.length, 0);
});

test('disabled profile produces no rules', () => {
  const s = state({ headers: [header('X-A', '1')] });
  s.profiles[0].enabled = false;
  assert.equal(buildRules(s).rules.length, 0);
});

test('one rule per include filter, exclude becomes allow rule', () => {
  const s = state({
    headers: [header('X-A', '1')],
    filters: [
      { id: 'f1', enabled: true, type: 'include', value: 'api\\.example\\.com' },
      { id: 'f2', enabled: true, type: 'include', value: 'localhost' },
      { id: 'f3', enabled: true, type: 'exclude', value: '\\.png$' },
    ],
  });
  const { rules } = buildRules(s);
  const mods = rules.filter((r) => r.action.type === 'modifyHeaders');
  const allows = rules.filter((r) => r.action.type === 'allow');
  assert.equal(mods.length, 2);
  assert.deepEqual(mods.map((r) => r.condition.regexFilter).sort(),
    ['api\\.example\\.com', 'localhost']);
  assert.equal(allows.length, 1);
  assert.equal(allows[0].condition.regexFilter, '\\.png$');
  assert.ok(allows[0].priority >= mods[0].priority);
});

test('resource type filters constrain conditions', () => {
  const s = state({
    headers: [header('X-A', '1')],
    filters: [{ id: 'f1', enabled: true, type: 'types', value: 'xmlhttprequest, main_frame' }],
  });
  const { rules } = buildRules(s);
  assert.deepEqual(rules[0].condition.resourceTypes, ['xmlhttprequest', 'main_frame']);
});

test('redirect rules use regexSubstitution', () => {
  const s = state({
    redirects: [{ id: 'r1', enabled: true, from: 'https://prod/(.*)', to: 'http://localhost/\\1' }],
  });
  const { rules, activeCount } = buildRules(s);
  assert.equal(rules[0].action.type, 'redirect');
  assert.equal(rules[0].action.redirect.regexSubstitution, 'http://localhost/\\1');
  assert.equal(rules[0].condition.regexFilter, 'https://prod/(.*)');
  assert.equal(activeCount, 1);
});

test('invalid regexes are skipped and reported', () => {
  const s = state({
    headers: [header('X-A', '1')],
    filters: [{ id: 'f1', enabled: true, type: 'include', value: '(?=lookahead)' }],
  });
  const { rules, errors } = buildRules(s, new Set(['(?=lookahead)']));
  assert.equal(rules.length, 0, 'filtered rule should be dropped, not widened to all URLs');
  assert.equal(errors.length, 1);
});

test('rule ids are unique and profiles get increasing priority', () => {
  const s = state({ headers: [header('X-A', '1')] });
  s.profiles.push({
    ...s.profiles[0], id: 'p2', headers: [header('X-B', '2')],
    respHeaders: [], redirects: [], filters: [],
  });
  const { rules } = buildRules(s);
  const ids = rules.map((r) => r.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(rules[0].priority, 1);
  assert.equal(rules[1].priority, 2);
});

test('collectRegexes gathers filters and redirects from enabled profiles only', () => {
  const s = state({
    filters: [{ id: 'f1', enabled: true, type: 'include', value: 'abc' }],
    redirects: [{ id: 'r1', enabled: true, from: 'def', to: 'x' }],
  });
  assert.deepEqual(collectRegexes(s).sort(), ['abc', 'def']);
  s.profiles[0].enabled = false;
  assert.deepEqual(collectRegexes(s), []);
});

test('imports ModHeader export format', () => {
  const modheader = [{
    title: 'My ModHeader Profile',
    backgroundColor: '#ff0000',
    headers: [{ enabled: true, name: 'X-Token', value: 'secret', comment: 'note' }],
    respHeaders: [{ enabled: false, name: 'X-Resp', value: '1' }],
    filters: [
      { enabled: true, type: 'urls', urlRegex: 'example\\.com' },
      { enabled: true, type: 'excludeUrls', urlRegex: 'admin' },
      { enabled: true, type: 'types', resourceType: ['xmlhttprequest'] },
    ],
    urlReplacements: [{ enabled: true, name: 'https://a/(.*)', value: 'https://b/\\1' }],
  }];
  const [p] = importProfiles(modheader, makeId);
  assert.equal(p.title, 'My ModHeader Profile');
  assert.equal(p.color, '#ff0000');
  assert.equal(p.headers[0].name, 'X-Token');
  assert.equal(p.headers[0].comment, 'note');
  assert.equal(p.respHeaders[0].enabled, false);
  assert.deepEqual(p.filters.map((f) => f.type), ['include', 'exclude', 'types']);
  assert.equal(p.filters[2].value, 'xmlhttprequest');
  assert.equal(p.redirects[0].from, 'https://a/(.*)');
  assert.equal(p.redirects[0].to, 'https://b/\\1');
});

test('imports native ReHeader export (single object or array)', () => {
  const native = {
    title: 'Native', color: '#123456', enabled: true,
    headers: [{ enabled: true, name: 'A', value: '1', comment: '' }],
    respHeaders: [], redirects: [{ enabled: true, from: 'x', to: 'y' }],
    filters: [{ enabled: true, type: 'include', value: 'z' }],
  };
  for (const input of [native, [native]]) {
    const profiles = importProfiles(input, makeId);
    assert.equal(profiles.length, 1);
    assert.equal(profiles[0].headers[0].name, 'A');
    assert.equal(profiles[0].redirects[0].to, 'y');
    assert.equal(profiles[0].filters[0].value, 'z');
  }
});

test('import rejects garbage without throwing', () => {
  assert.deepEqual(importProfiles(null, makeId), []);
  assert.deepEqual(importProfiles(42, makeId), []);
  assert.deepEqual(importProfiles([null, 'str'], makeId), []);
});

test('header name validation', () => {
  assert.ok(isValidHeaderName('X-Custom-Header'));
  assert.ok(isValidHeaderName('Authorization'));
  assert.ok(!isValidHeaderName('has space'));
  assert.ok(!isValidHeaderName('has:colon'));
  assert.ok(!isValidHeaderName(''));
});
