import {
  KNOWN_HEADERS, RESOURCE_TYPES, FILTER_TYPES, PROFILE_COLORS,
  uid, newHeader, newRedirect, newFilter, newProfile, defaultState,
} from '../src/data.js';
import { importProfiles } from '../src/rules.js';

// ---------------------------------------------------------------------------
// Storage shim: lets popup.html run in a plain browser tab (demo/screenshots)
// where chrome.storage is unavailable.
// ---------------------------------------------------------------------------
const isExtension = typeof chrome !== 'undefined' && !!chrome.storage?.local;

const store = isExtension
  ? {
      get: async () => (await chrome.storage.local.get('state')).state,
      set: async (state) => chrome.storage.local.set({ state }),
    }
  : (() => {
      let mem = demoState();
      return { get: async () => mem, set: async (s) => (mem = s) };
    })();

function demoState() {
  const p = newProfile(0);
  p.title = 'Local API';
  p.headers = [
    { id: uid(), enabled: true, name: 'Authorization', value: 'Bearer dev-token-123', comment: 'staging creds' },
    { id: uid(), enabled: true, name: 'X-Feature-Flags', value: 'new-checkout,dark-mode', comment: '' },
    { id: uid(), enabled: false, name: 'Accept-Language', value: 'de-DE', comment: '' },
  ];
  p.respHeaders = [
    { id: uid(), enabled: true, name: 'Access-Control-Allow-Origin', value: '*', comment: '' },
  ];
  p.filters = [{ id: uid(), enabled: true, type: 'include', value: 'localhost|127\\.0\\.0\\.1' }];
  const p2 = newProfile(1);
  p2.title = 'UA Spoof';
  return { profiles: [p, p2], selectedProfile: 0, paused: false, theme: 'auto' };
}

// ---------------------------------------------------------------------------
// State + undo
// ---------------------------------------------------------------------------
let state = null;
const undoStack = [];
let saveTimer = null;

function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => store.set(state), 150);
  updateStatus();
}

/** Snapshot state, apply fn, save, re-render. Use for structural changes. */
function mutate(fn, { rerender = true } = {}) {
  undoStack.push(JSON.stringify(state));
  if (undoStack.length > 50) undoStack.shift();
  fn(state);
  save();
  if (rerender) render();
}

function undo() {
  const prev = undoStack.pop();
  if (!prev) return;
  state = JSON.parse(prev);
  save();
  render();
  hideToast();
}

function profile() {
  state.selectedProfile = Math.min(state.selectedProfile, state.profiles.length - 1);
  return state.profiles[state.selectedProfile];
}

// ---------------------------------------------------------------------------
// DOM helpers
// ---------------------------------------------------------------------------
const $ = (sel) => document.querySelector(sel);

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (k === 'dataset') Object.assign(node.dataset, v);
    else if (v !== undefined && v !== null) node.setAttribute(k, v);
  }
  for (const child of children) {
    if (child == null) continue;
    node.append(child.nodeType ? child : document.createTextNode(child));
  }
  return node;
}

function svgIcon(path) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', path);
  s.append(p);
  return s;
}

const ICONS = {
  trash: 'M9 3h6l1 2h4v2H4V5h4l1-2zm-3 6h12l-.9 12.1a1 1 0 0 1-1 .9H7.9a1 1 0 0 1-1-.9L6 9zm4 2v9h1.5v-9H10zm3.5 0v9H15v-9h-1.5z',
  comment: 'M4 4h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H8l-4 4V5a1 1 0 0 1 1-1z',
  plus: 'M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6V5z',
};

// ---------------------------------------------------------------------------
// Render
// ---------------------------------------------------------------------------
function render() {
  document.body.dataset.theme = state.theme || 'auto';
  renderBanners();
  renderTabs();
  renderPanel();
  updateStatus();
  $('#pauseBtn').classList.toggle('active', state.paused);
  $('#pauseBtn').title = state.paused ? 'Resume all modifications' : 'Pause all modifications';
}

function renderBanners() {
  $('#pausedBanner').hidden = !state.paused;
}

async function renderErrors() {
  if (!isExtension) return;
  const { ruleErrors = [] } = await chrome.storage.session.get('ruleErrors');
  const banner = $('#errorBanner');
  banner.hidden = ruleErrors.length === 0;
  banner.textContent = ruleErrors.join('\n');
}

function renderTabs() {
  const nav = $('#profileTabs');
  nav.replaceChildren();
  state.profiles.forEach((p, i) => {
    const tab = el(
      'button',
      {
        class: `profile-tab${i === state.selectedProfile ? ' selected' : ''}${p.enabled ? '' : ' disabled'}`,
        style: `--tab-color:${p.color}`,
        title: p.enabled ? p.title : `${p.title} (off)`,
        onclick: () => { state.selectedProfile = i; save(); render(); },
      },
      el('span', { class: 'dot' }),
      el('span', {}, p.title),
    );
    nav.append(tab);
  });
  nav.append(
    el('button', {
      class: 'add-profile',
      title: 'New profile',
      onclick: () => mutate((s) => {
        s.profiles.push(newProfile(s.profiles.length));
        s.selectedProfile = s.profiles.length - 1;
      }),
    }, '+'),
  );
}

function renderPanel() {
  const p = profile();
  const panel = $('#profilePanel');
  panel.replaceChildren();

  // profile head: color swatch, title, on/off switch
  const swatch = el('button', {
    class: 'color-swatch',
    style: `background:${p.color}`,
    title: 'Profile color',
    onclick: (e) => openColorPicker(e.currentTarget, p),
  });
  const title = el('input', {
    class: 'profile-title',
    value: p.title,
    spellcheck: 'false',
    oninput: (e) => { p.title = e.target.value; save(); },
    onchange: () => render(),
  });
  panel.append(el('div', { class: 'profile-head' }, swatch, title, switchEl(p.enabled, (on) => {
    mutate(() => { p.enabled = on; });
  })));

  // Unscoped header modifications hit every site the user visits and can
  // break unrelated pages (credentialed CORS, logins, CSP). Nudge toward an
  // include filter whenever modifications are active with no URL scoping.
  const activeMods =
    p.headers.filter((h) => h.enabled && h.name.trim()).length +
    p.respHeaders.filter((h) => h.enabled && h.name.trim()).length;
  const scoped = (p.filters || []).some((f) => f.enabled && f.type === 'include' && f.value);
  if (p.enabled && activeMods && !scoped) {
    panel.append(el('div', { class: 'scope-note' },
      el('span', {}, 'Applies to every site you visit — unscoped headers can break unrelated pages.'),
      el('button', {
        class: 'link-btn',
        onclick: () => mutate(() => p.filters.push(newFilter('include'))),
      }, 'Limit to URLs'),
    ));
  }

  panel.append(
    headerSection('Request headers', p.headers, () => p.headers.push(newHeader())),
    headerSection('Response headers', p.respHeaders, () => p.respHeaders.push(newHeader())),
    redirectSection(p),
    filterSection(p),
  );
}

function switchEl(checked, onToggle) {
  const input = el('input', { type: 'checkbox' });
  input.checked = checked;
  input.addEventListener('change', () => onToggle(input.checked));
  return el('label', { class: 'switch' }, input, el('span', { class: 'track' }));
}

function sectionHead(name, count, onAdd) {
  return el(
    'div',
    { class: 'section-head' },
    el('h2', {}, name),
    count ? el('span', { class: 'count' }, String(count)) : null,
    el('span', { class: 'spacer' }),
    el('button', { class: 'add-row-btn', onclick: onAdd }, plusLabel(), 'Add'),
  );
}

function plusLabel() {
  const s = svgIcon(ICONS.plus);
  s.setAttribute('width', '12');
  s.setAttribute('height', '12');
  s.style.fill = 'currentColor';
  return s;
}

function headerSection(name, rows, addFn) {
  const active = rows.filter((r) => r.enabled && r.name.trim()).length;
  const section = el('div', { class: 'section' },
    sectionHead(name, active, () => mutate(() => addFn())),
  );
  if (!rows.length) {
    section.append(el('div', { class: 'empty-note' }, 'None — click Add to create one.'));
    return section;
  }
  for (const row of rows) {
    const nameInput = el('input', {
      class: 'cell cell-name',
      list: 'headerNames',
      placeholder: 'Header name',
      spellcheck: 'false',
      value: row.name,
      oninput: (e) => { row.name = e.target.value; save(); },
    });
    const valueInput = el('input', {
      class: 'cell cell-value',
      placeholder: 'Value (empty = remove header)',
      spellcheck: 'false',
      value: row.value,
      oninput: (e) => { row.value = e.target.value; save(); },
    });
    const commentBtn = el('button', {
      class: `row-btn${row.comment || row._showComment ? ' on' : ''}`,
      title: 'Comment',
      onclick: () => { row._showComment = !row._showComment; render(); },
    }, svgIcon(ICONS.comment));
    section.append(rowEl(row, rows, [nameInput, valueInput, commentBtn]));
    if (row.comment || row._showComment) {
      section.append(el('div', { class: 'comment-row' },
        el('input', {
          class: 'cell',
          placeholder: 'Comment…',
          value: row.comment || '',
          oninput: (e) => { row.comment = e.target.value; save(); },
        }),
      ));
    }
  }
  return section;
}

function redirectSection(p) {
  const rows = p.redirects;
  const active = rows.filter((r) => r.enabled && r.from && r.to).length;
  const section = el('div', { class: 'section' },
    sectionHead('Redirect URLs', active, () => mutate(() => rows.push(newRedirect()))),
  );
  if (!rows.length) {
    section.append(el('div', { class: 'empty-note' },
      'Redirect requests matching a regex to a new URL. Use \\0…\\9 for capture groups.'));
    return section;
  }
  for (const row of rows) {
    const from = regexInput({
      class: 'cell cell-from',
      placeholder: 'https://api\\.prod\\.example\\.com/(.*)',
      value: row.from,
    }, (v) => { row.from = v; save(); });
    const to = el('input', {
      class: 'cell cell-to',
      placeholder: 'http://localhost:3000/\\1',
      spellcheck: 'false',
      value: row.to,
      oninput: (e) => { row.to = e.target.value; save(); },
    });
    section.append(rowEl(row, rows, [from, el('span', { class: 'arrow' }, '→'), to]));
  }
  return section;
}

function filterSection(p) {
  const rows = p.filters;
  const active = rows.filter((r) => r.enabled && r.value).length;
  const section = el('div', { class: 'section' },
    sectionHead('Filters', active, () => mutate(() => rows.push(newFilter()))),
  );
  if (!rows.length) {
    section.append(el('div', { class: 'empty-note' },
      'No filters — this profile applies to all requests on all sites.'));
    return section;
  }
  for (const row of rows) {
    const select = el('select', { class: 'cell' });
    for (const [value, label] of Object.entries(FILTER_TYPES)) {
      const opt = el('option', { value }, label);
      if (row.type === value) opt.selected = true;
      select.append(opt);
    }
    select.addEventListener('change', () => {
      mutate(() => { row.type = select.value; row.value = ''; });
    });

    let valueInput;
    if (row.type === 'types') {
      valueInput = el('input', {
        class: 'cell cell-filter',
        list: 'resourceTypes',
        placeholder: 'xmlhttprequest, main_frame, …',
        spellcheck: 'false',
        value: row.value,
        oninput: (e) => { row.value = e.target.value; save(); },
        onchange: () => render(),
      });
    } else {
      valueInput = regexInput({
        class: 'cell cell-filter',
        placeholder: row.type === 'include' ? '.*://api\\.example\\.com/.*' : '.*\\.png$',
        value: row.value,
        onchange: () => render(),
      }, (v) => { row.value = v; save(); });
    }
    section.append(rowEl(row, rows, [select, valueInput]));
  }
  return section;
}

/** Common row chrome: enable checkbox, cells, delete button. */
function rowEl(row, rows, cells) {
  const checkbox = el('input', { type: 'checkbox', title: 'Enable' });
  checkbox.checked = row.enabled;
  checkbox.addEventListener('change', () => {
    mutate(() => { row.enabled = checkbox.checked; });
  });
  const del = el('button', {
    class: 'row-btn del',
    title: 'Delete',
    onclick: () => {
      mutate(() => rows.splice(rows.indexOf(row), 1));
      showToast('Row deleted');
    },
  }, svgIcon(ICONS.trash));
  return el('div', { class: `row${row.enabled ? '' : ' off'}` }, checkbox, ...cells, del);
}

/** Input that live-validates its value as an RE2 regex. */
function regexInput(attrs, onValue) {
  const input = el('input', { ...attrs, spellcheck: 'false' });
  const validate = async () => {
    if (!isExtension || !input.value) { input.classList.remove('invalid'); return; }
    try {
      const { isSupported, reason } = await chrome.declarativeNetRequest
        .isRegexSupported({ regex: input.value });
      input.classList.toggle('invalid', !isSupported);
      input.title = isSupported ? '' : `Unsupported regex (${reason || 'RE2 syntax required'})`;
    } catch { /* API unavailable */ }
  };
  input.addEventListener('input', (e) => { onValue(e.target.value); validate(); });
  validate();
  return input;
}

function openColorPicker(anchor, p) {
  closeColorPicker();
  const pop = el('div', { class: 'color-pop', id: 'colorPop' });
  for (const color of PROFILE_COLORS) {
    pop.append(el('button', {
      style: `background:${color}`,
      onclick: () => { mutate(() => { p.color = color; }); closeColorPicker(); },
    }));
  }
  const rect = anchor.getBoundingClientRect();
  pop.style.top = `${rect.bottom + 6}px`;
  pop.style.left = `${rect.left}px`;
  document.body.append(pop);
}

function closeColorPicker() {
  document.getElementById('colorPop')?.remove();
}

// ---------------------------------------------------------------------------
// Status bar
// ---------------------------------------------------------------------------
function updateStatus() {
  let count = 0;
  for (const p of state.profiles) {
    if (!p.enabled) continue;
    count += p.headers.filter((h) => h.enabled && h.name.trim()).length;
    count += p.respHeaders.filter((h) => h.enabled && h.name.trim()).length;
    count += p.redirects.filter((r) => r.enabled && r.from && r.to).length;
  }
  $('#statusText').textContent = state.paused
    ? 'Paused'
    : `${count} active modification${count === 1 ? '' : 's'}`;
}

// ---------------------------------------------------------------------------
// Toast / undo
// ---------------------------------------------------------------------------
let toastTimer = null;
function showToast(text) {
  $('#toastText').textContent = text;
  $('#toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, 4000);
}
function hideToast() { $('#toast').hidden = true; }

// ---------------------------------------------------------------------------
// Menu
// ---------------------------------------------------------------------------
function buildMenu() {
  const menu = $('#menu');
  menu.replaceChildren();
  const item = (label, fn, cls = '') => {
    menu.append(el('button', { class: cls, onclick: () => { menu.hidden = true; fn(); } }, label));
  };
  const sep = () => menu.append(el('div', { class: 'sep' }));

  item('Clone profile', () => mutate((s) => {
    const copy = JSON.parse(JSON.stringify(profile()));
    copy.id = uid();
    copy.title += ' (copy)';
    s.profiles.splice(s.selectedProfile + 1, 0, copy);
    s.selectedProfile += 1;
  }));
  item('Delete profile', () => {
    mutate((s) => {
      s.profiles.splice(s.selectedProfile, 1);
      if (!s.profiles.length) s.profiles.push(newProfile(0));
      s.selectedProfile = Math.max(0, s.selectedProfile - 1);
    });
    showToast('Profile deleted');
  }, 'danger');
  sep();
  item('Export profile', () => downloadJSON([exportable(profile())], `${profile().title}.json`));
  item('Export all profiles', () => downloadJSON(state.profiles.map(exportable), 'reheader-profiles.json'));
  item('Copy profile JSON', async () => {
    await navigator.clipboard.writeText(JSON.stringify([exportable(profile())], null, 2));
    showToast('Copied to clipboard');
  });
  item('Import (ReHeader / ModHeader)', () => $('#importFile').click());
  sep();
  const themes = { auto: 'System', light: 'Light', dark: 'Dark' };
  const next = { auto: 'light', light: 'dark', dark: 'auto' };
  menu.append(el('button', {
    onclick: () => { state.theme = next[state.theme || 'auto']; save(); render(); buildMenu(); },
  }, 'Theme', el('span', { class: 'hint' }, themes[state.theme || 'auto'])));
  item('Undo last change', undo);
}

function exportable(p) {
  const { id, ...rest } = p;
  return {
    ...rest,
    headers: p.headers.map(({ id, _showComment, ...h }) => h),
    respHeaders: p.respHeaders.map(({ id, _showComment, ...h }) => h),
    redirects: p.redirects.map(({ id, ...r }) => r),
    filters: p.filters.map(({ id, ...f }) => f),
  };
}

function downloadJSON(data, filename) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: filename.replace(/[^\w. -]+/g, '_') });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

async function handleImport(file) {
  try {
    const data = JSON.parse(await file.text());
    const profiles = importProfiles(data, uid);
    if (!profiles.length) throw new Error('No profiles found');
    mutate((s) => {
      s.profiles.push(...profiles);
      s.selectedProfile = s.profiles.length - 1;
    });
    showToast(`Imported ${profiles.length} profile${profiles.length === 1 ? '' : 's'}`);
  } catch (e) {
    showToast(`Import failed: ${e.message}`);
  }
}

// ---------------------------------------------------------------------------
// Init
// ---------------------------------------------------------------------------
async function init() {
  state = (await store.get()) || defaultState();

  // Demo mode: allow ?theme=light|dark for docs screenshots.
  const themeParam = new URLSearchParams(location.search).get('theme');
  if (!isExtension && themeParam) state.theme = themeParam;

  const dl = $('#headerNames');
  for (const name of KNOWN_HEADERS) dl.append(el('option', { value: name }));
  const rt = $('#resourceTypes');
  for (const t of RESOURCE_TYPES) rt.append(el('option', { value: t }));

  $('#pauseBtn').addEventListener('click', () => {
    mutate((s) => { s.paused = !s.paused; });
  });
  $('#resumeBtn').addEventListener('click', () => mutate((s) => { s.paused = false; }));
  $('#undoBtn').addEventListener('click', undo);

  $('#menuBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    const menu = $('#menu');
    if (menu.hidden) buildMenu();
    menu.hidden = !menu.hidden;
  });
  document.addEventListener('click', (e) => {
    if (!$('#menu').contains(e.target)) $('#menu').hidden = true;
    if (!e.target.closest('.color-pop, .color-swatch')) closeColorPicker();
  });
  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'z' && document.activeElement?.tagName !== 'INPUT') {
      e.preventDefault();
      undo();
    }
  });
  $('#importFile').addEventListener('change', (e) => {
    if (e.target.files[0]) handleImport(e.target.files[0]);
    e.target.value = '';
  });

  render();
  renderErrors();
  if (isExtension) {
    chrome.storage.session.onChanged?.addListener?.((changes) => {
      if (changes.ruleErrors) renderErrors();
    });
  }
}

init();
