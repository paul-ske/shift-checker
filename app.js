import {
  addDays, parseDate, today, weekday, shiftOn, dayStatus, bothOff, formatHours,
  normalizeConfig, encodeConfig, decodeConfig, PRESETS,
} from './shifts.js';

const STORE_KEY = 'shift-checker:v1';
const PALETTE = ['#2563eb', '#db2777', '#059669', '#d97706', '#7c3aed', '#0891b2'];

const DEFAULT_CONFIG = {
  workers: [
    { name: 'Worker 1', colour: PALETTE[0], anchorDate: '2026-12-14', cycle: PRESETS['4on4off'].cycle(), exceptions: {} },
    { name: 'Worker 2', colour: PALETTE[1], anchorDate: '2026-12-16', cycle: PRESETS['2d2n4o'].cycle(), exceptions: {} },
  ],
};

// ---------- state ----------

let config = load();
let selected = today();
let monthStart = selected.slice(0, 8) + '01';
let pendingImport = null;

function load() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) return normalizeConfig(JSON.parse(raw));
  } catch (e) {
    console.warn('Could not read saved setup', e);
  }
  return normalizeConfig(DEFAULT_CONFIG);
}

function save() {
  localStorage.setItem(STORE_KEY, JSON.stringify(config));
}

// ---------- helpers ----------

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function fmt(date, opts) {
  return new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', ...opts }).format(parseDate(date));
}

function daysInMonth(first) {
  const [y, m] = first.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function addMonths(first, n) {
  const [y, m] = first.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 10);
}

// ---------- views ----------

function showView(name) {
  for (const v of ['day', 'month', 'settings']) $(`#view-${v}`).hidden = v !== name;
  for (const b of document.querySelectorAll('.tabs button')) b.classList.toggle('active', b.dataset.view === name);
  render();
}

function currentView() {
  return document.querySelector('.tabs button.active').dataset.view;
}

function render() {
  const v = currentView();
  if (v === 'day') renderDay();
  else if (v === 'month') renderMonth();
  else renderSettings();
}

// ----- day -----

function renderDay() {
  $('#day-title').textContent = fmt(selected, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  $('#date-input').value = selected;
  $('#today-btn').hidden = selected === today();
  $('#both-off').hidden = config.workers.length < 2 || !bothOff(config.workers, selected);
  $('#both-off').textContent = config.workers.length === 2 ? 'Both off this day' : 'Everyone off this day';

  $('#cards').innerHTML = config.workers.map((w) => {
    const { shift, carryover } = dayStatus(w, selected);
    const changed = Object.hasOwn(w.exceptions, selected);
    const notes = [];
    if (carryover) notes.push(`Finishing ${esc(carryover.end)} from last night's ${esc(carryover.label)} shift`);
    if (changed) notes.push('Changed from the usual pattern');
    return `
      <div class="card worker-card" style="--c:${w.colour}">
        <div class="name">${esc(w.name)}</div>
        ${shift
          ? `<div class="status">Working</div><div class="hours">${esc(shift.label)} · ${esc(formatHours(shift))}</div>`
          : `<div class="status off">Off</div>`}
        ${notes.map((n) => `<div class="note">${n}</div>`).join('')}
      </div>`;
  }).join('');
}

// ----- month -----

function renderMonth() {
  $('#month-title').textContent = fmt(monthStart, { month: 'long', year: 'numeric' });
  $('#legend').innerHTML = config.workers.map((w) => `<span style="--c:${w.colour}">${esc(w.name)}</span>`).join('')
    + (config.workers.length > 1 ? '<span class="both">All off</span>' : '');

  const lead = weekday(monthStart);
  const n = daysInMonth(monthStart);
  const t = today();
  let html = '<div class="day-cell empty"></div>'.repeat(lead);
  for (let d = 0; d < n; d++) {
    const date = addDays(monthStart, d);
    const classes = ['day-cell'];
    if (config.workers.length > 1 && bothOff(config.workers, date)) classes.push('both-off');
    if (date === t) classes.push('today');
    const bars = config.workers.map((w) => {
      const s = shiftOn(w, date);
      return s
        ? `<div class="bar" style="--c:${w.colour}">${esc(s.label)}</div>`
        : '<div class="bar off"></div>';
    }).join('');
    html += `<button class="${classes.join(' ')}" data-date="${date}" aria-label="${fmt(date, { day: 'numeric', month: 'long' })}">
      <span class="num">${d + 1}</span>${bars}</button>`;
  }
  $('#month-grid').innerHTML = html;
}

// ----- settings -----

function renderSettings() {
  const presetOptions = Object.entries(PRESETS).map(([k, p]) => `<option value="${k}">${esc(p.name)}</option>`).join('');

  $('#workers-edit').innerHTML = config.workers.map((w, wi) => {
    const rows = w.cycle.map((s, i) => `
      <div class="cycle-row">
        <span class="n">${i + 1}</span>
        <div class="fields">
          ${s
            ? `<input type="text" data-f="label" data-i="${i}" value="${esc(s.label)}" aria-label="Shift name">
               <input type="time" data-f="start" data-i="${i}" value="${s.start}" aria-label="Start">
               <input type="time" data-f="end" data-i="${i}" value="${s.end}" aria-label="End">
               <button class="small" data-act="toggle" data-i="${i}">Off</button>`
            : `<span class="muted">Off</span>
               <button class="small" data-act="toggle" data-i="${i}">Make work day</button>`}
        </div>
        <div class="btns">
          <button data-act="up" data-i="${i}" aria-label="Move up" ${i === 0 ? 'disabled' : ''}>↑</button>
          <button data-act="down" data-i="${i}" aria-label="Move down" ${i === w.cycle.length - 1 ? 'disabled' : ''}>↓</button>
          <button data-act="del" data-i="${i}" aria-label="Remove day">✕</button>
        </div>
      </div>`).join('');

    const preview = Array.from({ length: 14 }, (_, k) => {
      const date = addDays(today(), k);
      const s = shiftOn(w, date);
      return `<div class="${s ? 'on' : ''}">${fmt(date, { weekday: 'narrow' })}<br>${fmt(date, { day: 'numeric' })}<br>${s ? esc(s.label.slice(0, 1)) : '–'}</div>`;
    }).join('');

    const exDates = Object.keys(w.exceptions).sort();
    const exRows = exDates.map((d) => {
      const s = w.exceptions[d];
      return `<div class="ex-row">
        <span>${fmt(d, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}: ${s ? `${esc(s.label)} ${esc(formatHours(s))}` : 'Off'}</span>
        <button class="small danger" data-act="del-ex" data-date="${d}">Remove</button>
      </div>`;
    }).join('');

    return `
      <div class="card" data-w="${wi}" style="--c:${w.colour}">
        <div class="row">
          <input type="color" data-f="colour" value="${w.colour}" aria-label="Colour">
          <input type="text" data-f="name" value="${esc(w.name)}" aria-label="Name" style="flex:1">
          ${config.workers.length > 1 ? '<button class="small danger" data-act="del-worker">Remove</button>' : ''}
        </div>

        <div class="edit-block">
          <h3>Shift cycle (${w.cycle.length} days)</h3>
          <div class="row">
            <label class="field">Date of day 1
              <input type="date" data-f="anchorDate" value="${w.anchorDate}">
            </label>
            <label class="field">Start from a pattern
              <select data-act="preset"><option value="">Choose…</option>${presetOptions}</select>
            </label>
          </div>
          ${rows}
          <div class="row" style="margin-top:8px">
            <button class="small" data-act="add-work">+ Work day</button>
            <button class="small" data-act="add-off">+ Off day</button>
          </div>
        </div>

        <div class="edit-block">
          <h3>Next 14 days</h3>
          <div class="preview">${preview}</div>
        </div>

        <div class="edit-block">
          <h3>One-off changes</h3>
          ${exRows || '<p class="muted small">None. Use these for holidays, swaps and overtime.</p>'}
          <div class="row" style="margin-top:8px">
            <input type="date" data-new="date" value="${selected}" aria-label="Date">
            <select data-new="kind" aria-label="Type">
              <option value="off">Off</option>
              <option value="work">Working</option>
            </select>
            <input type="text" data-new="label" placeholder="Name" value="Overtime" style="width:90px" aria-label="Shift name">
            <input type="time" data-new="start" value="07:00" aria-label="Start">
            <input type="time" data-new="end" value="19:00" aria-label="End">
            <button class="small primary" data-act="add-ex">Add</button>
          </div>
        </div>
      </div>`;
  }).join('') + (config.workers.length < 6 ? '<button id="add-worker" class="small" style="margin-bottom:12px">+ Add worker</button>' : '');
}

function commit() {
  save();
  renderSettings();
}

function onSettingsChange(e) {
  const el = e.target;
  const card = el.closest('[data-w]');
  if (!card) return;
  const w = config.workers[+card.dataset.w];

  if (el.dataset.act === 'preset') {
    if (!el.value) return;
    w.cycle = PRESETS[el.value].cycle();
    return commit();
  }
  const f = el.dataset.f;
  if (!f) return;
  if (el.dataset.i !== undefined) {
    const s = w.cycle[+el.dataset.i];
    if (!s) return;
    if ((f === 'start' || f === 'end') && !el.value) return;
    s[f] = f === 'label' ? el.value.trim() || 'Shift' : el.value;
  } else if (f === 'name') {
    w.name = el.value.trim() || 'Worker';
  } else if (f === 'anchorDate') {
    if (el.value) w.anchorDate = el.value;
  } else if (f === 'colour') {
    w.colour = el.value;
  }
  commit();
}

function onSettingsClick(e) {
  if (e.target.id === 'add-worker') {
    const used = new Set(config.workers.map((w) => w.colour));
    config.workers.push({
      name: `Worker ${config.workers.length + 1}`,
      colour: PALETTE.find((c) => !used.has(c)) ?? PALETTE[0],
      anchorDate: today(),
      cycle: PRESETS['4on4off'].cycle(),
      exceptions: {},
    });
    return commit();
  }
  const btn = e.target.closest('button[data-act]');
  const card = e.target.closest('[data-w]');
  if (!btn || !card) return;
  const wi = +card.dataset.w;
  const w = config.workers[wi];
  const i = +btn.dataset.i;
  const c = w.cycle;

  switch (btn.dataset.act) {
    case 'toggle': {
      if (c[i]) {
        c[i] = null;
      } else {
        // Copy the nearest work day's times so the new day starts sensible
        const near = c.slice(0, i).reverse().find(Boolean) ?? c.find(Boolean);
        c[i] = near ? { ...near } : { label: 'Day', start: '07:00', end: '19:00' };
      }
      break;
    }
    case 'up': [c[i - 1], c[i]] = [c[i], c[i - 1]]; break;
    case 'down': [c[i + 1], c[i]] = [c[i], c[i + 1]]; break;
    case 'del': c.splice(i, 1); break;
    case 'add-work': {
      const last = [...c].reverse().find(Boolean);
      c.push(last ? { ...last } : { label: 'Day', start: '07:00', end: '19:00' });
      break;
    }
    case 'add-off': c.push(null); break;
    case 'del-worker':
      if (!confirm(`Remove ${w.name}?`)) return;
      config.workers.splice(wi, 1);
      break;
    case 'del-ex': delete w.exceptions[btn.dataset.date]; break;
    case 'add-ex': {
      const v = (k) => card.querySelector(`[data-new="${k}"]`).value;
      const date = v('date');
      if (!date) return;
      if (v('kind') === 'off') {
        w.exceptions[date] = null;
      } else {
        if (!v('start') || !v('end')) return;
        w.exceptions[date] = { label: v('label').trim() || 'Shift', start: v('start'), end: v('end') };
      }
      break;
    }
    default: return;
  }
  commit();
}

// ---------- sharing ----------

async function share() {
  const url = `${location.origin}${location.pathname}#setup=${encodeConfig(config)}`;
  const out = $('#share-out');
  if (navigator.share) {
    try {
      await navigator.share({ title: 'Shift Checker setup', url });
      return;
    } catch (e) {
      if (e.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    out.textContent = 'Link copied to the clipboard: ' + url;
  } catch {
    out.textContent = url;
  }
  out.hidden = false;
}

function checkImportLink() {
  const m = location.hash.match(/^#setup=([A-Za-z0-9_-]+)/);
  if (!m) return;
  try {
    pendingImport = decodeConfig(m[1]);
    const names = pendingImport.workers.map((w) => w.name).join(', ');
    $('#import-banner p').textContent = `Someone shared a shift setup with you (${names}). Import it? This replaces your current setup.`;
  } catch {
    $('#import-banner p').textContent = 'This share link is damaged and cannot be imported.';
    $('#import-yes').hidden = true;
  }
  $('#import-banner').hidden = false;
}

function clearHash() {
  history.replaceState(null, '', location.pathname + location.search);
  $('#import-banner').hidden = true;
  pendingImport = null;
}

// ---------- wiring ----------

function setDate(d) {
  selected = d;
  monthStart = d.slice(0, 8) + '01';
  renderDay();
}

$('#prev-day').onclick = () => setDate(addDays(selected, -1));
$('#next-day').onclick = () => setDate(addDays(selected, 1));
$('#today-btn').onclick = () => setDate(today());
$('#date-input').onchange = (e) => e.target.value && setDate(e.target.value);

$('#prev-month').onclick = () => { monthStart = addMonths(monthStart, -1); renderMonth(); };
$('#next-month').onclick = () => { monthStart = addMonths(monthStart, 1); renderMonth(); };
$('#month-grid').onclick = (e) => {
  const cell = e.target.closest('[data-date]');
  if (!cell) return;
  selected = cell.dataset.date;
  showView('day');
};

for (const b of document.querySelectorAll('.tabs button')) b.onclick = () => showView(b.dataset.view);

$('#workers-edit').addEventListener('change', onSettingsChange);
$('#view-settings').addEventListener('click', onSettingsClick);
$('#share-btn').onclick = share;

$('#import-yes').onclick = () => {
  if (pendingImport) {
    config = pendingImport;
    save();
  }
  clearHash();
  render();
};
$('#import-no').onclick = clearHash;

// Re-check "today" when the app comes back to the foreground on a new day
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) render();
});

checkImportLink();
render();

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Service worker failed', e));
}
