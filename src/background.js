// ReHeader service worker: mirrors stored state into declarativeNetRequest
// dynamic rules. Header rewriting happens inside the browser's network stack —
// this extension never observes request or response contents.

import { buildRules, collectRegexes } from './rules.js';
import { defaultState } from './data.js';

chrome.runtime.onInstalled.addListener(async () => {
  const { state } = await chrome.storage.local.get('state');
  if (!state) await chrome.storage.local.set({ state: defaultState() });
  await rebuild();
});

chrome.runtime.onStartup.addListener(rebuild);

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.state) rebuild();
});

let rebuilding = null;

async function rebuild() {
  // Serialize concurrent rebuilds; the trailing call re-reads latest state.
  if (rebuilding) return rebuilding.then(rebuild);
  rebuilding = doRebuild().finally(() => (rebuilding = null));
  return rebuilding;
}

async function doRebuild() {
  const { state } = await chrome.storage.local.get('state');
  if (!state) return;

  const invalid = new Set();
  for (const regex of collectRegexes(state)) {
    try {
      const { isSupported } = await chrome.declarativeNetRequest.isRegexSupported({
        regex,
      });
      if (!isSupported) invalid.add(regex);
    } catch {
      invalid.add(regex);
    }
  }

  const { rules, errors, activeCount } = buildRules(state, invalid);

  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  try {
    await chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds: existing.map((r) => r.id),
      addRules: rules,
    });
  } catch (e) {
    // A rule Chrome rejects at runtime (rare — regexes are pre-validated).
    // Clear everything rather than leave stale modifications active.
    await chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds: existing.map((r) => r.id),
    });
    errors.push(String(e?.message || e));
  }

  await chrome.storage.session.set({ ruleErrors: errors });
  await updateBadge(state, activeCount);
}

async function updateBadge(state, activeCount) {
  const selected = state.profiles[state.selectedProfile] || state.profiles[0];
  if (state.paused || !activeCount) {
    await chrome.action.setBadgeText({ text: '' });
  } else {
    await chrome.action.setBadgeText({ text: String(activeCount) });
    await chrome.action.setBadgeBackgroundColor({
      color: selected?.color || '#6d5ef2',
    });
    await chrome.action.setBadgeTextColor({ color: '#ffffff' });
  }
  const suffix = state.paused ? '-gray' : '';
  await chrome.action.setIcon({
    path: {
      16: `/icons/icon16${suffix}.png`,
      32: `/icons/icon32${suffix}.png`,
      48: `/icons/icon48${suffix}.png`,
      128: `/icons/icon128${suffix}.png`,
    },
  });
}
