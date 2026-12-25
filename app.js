// Live rates come from Coinbase. The daily source fills any code Coinbase lacks,
// and takes over completely if Coinbase cannot be reached.
const LIVE = 'https://api.coinbase.com/v2/exchange-rates?currency=USD';
const DAILY = 'https://open.er-api.com/v6/latest/USD';
const EVERY = 60000; // refresh while the app is on screen
const $ = s => document.querySelector(s);
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));

let codes = load('codes', ['USD', 'SZL', 'THB', 'GBP', 'EUR']);
let active = load('active', 'SZL');
let expr = load('expr', '1');
let data = load('rates', null);
if (!data?.source) data = null; // drop rates saved by the first version
let decimals = load('decimals', false);
let target = null; // row being changed; null = add a new row

const names = new Intl.DisplayNames(['en'], { type: 'currency' });
// Coinbase also lists crypto; only codes with a currency name are kept.
const isCurrency = c => /^[A-Z]{3}$/.test(c) && names.of(c) !== c;
const flag = c => String.fromCodePoint(...[...c.slice(0, 2)].map(l => 127397 + l.charCodeAt()));

// Calculator: × ÷ before + −. "a + b%" means b percent of a.
function evaluate(s) {
  const t = s.match(/\d*\.?\d+\.?%?|[+−×÷]/g) || [];
  let sum = 0, term = null, sign = 1, op = null;
  for (const x of t) {
    if ('+−'.includes(x)) { sum += sign * (term ?? 0); sign = x === '+' ? 1 : -1; term = null; op = null; }
    else if ('×÷'.includes(x)) op = x;
    else {
      let n = parseFloat(x);
      if (x.endsWith('%')) n = term === null && sum ? sum * n / 100 : n / 100;
      term = op === '×' ? term * n : op === '÷' ? term / n : n;
      op = null;
    }
  }
  return sum + sign * (term ?? 0);
}

const fmt = n => Number.isFinite(n)
  ? n.toLocaleString('en-US', { minimumFractionDigits: decimals ? 2 : 0, maximumFractionDigits: decimals ? 2 : 0 })
  : '—';
// Group thousands in what is being typed, keeping the decimals as entered.
const pretty = s => s.replace(/\d+(\.\d*)?/g, m => {
  const [i, d] = m.split('.');
  return Number(i).toLocaleString('en-US') + (d === undefined ? '' : '.' + d);
});

function fill(el, children) {
  el.textContent = '';
  el.append(...children);
}

function render() {
  const rates = data?.rates;
  const amount = evaluate(expr);
  fill($('#rows'), codes.map(c => {
    const row = document.createElement('div');
    row.className = 'row';
    const cur = document.createElement('button');
    cur.className = 'cur';
    cur.textContent = `${flag(c)} ${c}`;
    cur.onclick = () => openPicker(c);
    const val = document.createElement('button');
    val.className = 'val' + (c === active ? ' on' : '');
    val.dataset.code = c;
    val.textContent = c === active ? pretty(expr) || '0'
      : rates ? fmt(amount / rates[active] * rates[c]) : '—';
    val.onclick = () => {
      if (c === active) return;
      if (rates?.[c] && rates[active]) expr = String(+(amount / rates[active] * rates[c]).toFixed(2));
      active = c; render();
    };
    row.append(cur, val);
    return row;
  }));
  save('codes', codes); save('active', active); save('expr', expr);
}

const clock = t => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' });

function status(failed) {
  const el = $('#status');
  if (!data) { el.textContent = failed ? 'No rates. Check connection' : 'Loading…'; el.className = 'old'; return; }
  const live = data.source === 'live';
  el.textContent = (failed ? 'Offline · saved ' : live ? 'Live · ' : 'Daily rates · ') + clock(data.time);
  el.className = failed || !live ? 'old' : '';
  $('#stamp').textContent = `Showing ${live ? 'live Coinbase' : 'daily'} rates from ${clock(data.time)}.` +
    (data.daily.length ? ` Daily rate used for: ${data.daily.filter(c => codes.includes(c)).join(', ') || 'none of your currencies'}.` : '');
}

async function getJSON(url) {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 8000);
  try {
    const r = await fetch(url, { cache: 'no-store', signal: stop.signal });
    if (!r.ok) throw new Error(r.status);
    return await r.json();
  } finally { clearTimeout(timer); }
}

async function fetchRates() {
  const [live, daily] = await Promise.allSettled([getJSON(LIVE), getJSON(DAILY)]);
  const l = {};
  for (const [c, v] of Object.entries(live.value?.data?.rates || {})) if (+v > 0 && isCurrency(c)) l[c] = +v;
  const d = daily.value?.result === 'success' ? daily.value.rates : null;
  if (Object.keys(l).length) {
    const only = Object.keys(d || {}).filter(c => !(c in l));
    return { rates: { ...Object.fromEntries(only.map(c => [c, d[c]])), ...l }, daily: only, time: Date.now(), source: 'live' };
  }
  if (d) return { rates: d, daily: [], time: daily.value.time_last_update_unix * 1000, source: 'daily' };
  throw new Error('no rates');
}

let busy = false;
async function refresh() {
  if (busy) return;
  busy = true;
  try {
    data = await fetchRates();
    save('rates', data);
    status(false);
  } catch { status(true); }
  busy = false;
  render();
}

function openPicker(code) {
  target = code;
  $('#search').value = '';
  listCurrencies();
  $('#picker').showModal();
}
function listCurrencies() {
  const q = $('#search').value.toLowerCase();
  const all = Object.keys(data?.rates || {}).filter(c => `${c} ${names.of(c)}`.toLowerCase().includes(q));
  fill($('#list'), all.map(c => {
    const b = document.createElement('button');
    b.textContent = `${flag(c)} ${c} · ${names.of(c)}`;
    b.disabled = codes.includes(c);
    b.onclick = () => {
      if (target) { codes[codes.indexOf(target)] = c; if (active === target) active = c; }
      else codes.push(c);
      $('#picker').close(); render();
    };
    return b;
  }));
}

function press(k) {
  const last = expr.split(/[+−×÷]/).pop();
  if (k === 'C') expr = '';
  else if (k === '←') expr = expr.slice(0, -1);
  else if (k === '=') { const n = evaluate(expr); expr = Number.isFinite(n) ? String(+n.toFixed(2)).replace('-', '−') : ''; }
  else if ('+−×÷'.includes(k)) { if (expr) expr = expr.replace(/[+−×÷]$/, '') + k; }
  else if (k === '%') { if (/[\d.]$/.test(expr)) expr += '%'; }
  else if (expr.length < 24 && !last.endsWith('%')) {
    if (k === '.') { if (!last.includes('.')) expr += last ? '.' : '0.'; }
    else expr = last === '0' ? expr.slice(0, -1) + k : expr + k;
  }
  render();
}

for (const k of ['C', '←', '%', '÷', '7', '8', '9', '×', '4', '5', '6', '−', '1', '2', '3', '+', '0', '.', '=']) {
  const b = document.createElement('button');
  b.textContent = k;
  b.className = 'C←%'.includes(k) ? 'top' : '÷×−+='.includes(k) ? 'op' : k === '0' ? 'wide' : '';
  b.onclick = () => press(k);
  $('#pad').append(b);
}

$('#refresh').onclick = refresh;
$('#infoBtn').onclick = () => $('#info').showModal();
$('#setBtn').onclick = () => $('#settings').showModal();
$('#search').oninput = listCurrencies;
$('#decimals').checked = decimals;
$('#decimals').onchange = e => { decimals = e.target.checked; save('decimals', decimals); render(); };
$('#add').onclick = () => { $('#settings').close(); openPicker(null); };
$('#remove').onclick = () => {
  if (codes.length > 2) {
    const amount = evaluate(expr), from = active;
    codes = codes.filter(c => c !== from);
    active = codes[0];
    if (data?.rates[from] && data.rates[active]) expr = String(+(amount / data.rates[from] * data.rates[active]).toFixed(2));
  }
  $('#settings').close(); render();
};
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());

status(false); render(); refresh();
// Fresh rates each time the app comes back to the screen, then every minute.
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
window.addEventListener('online', refresh);
setInterval(() => { if (!document.hidden) refresh(); }, EVERY);
// The Android app serves these files itself, so it needs no service worker.
if ('serviceWorker' in navigator && location.hostname !== 'appassets.androidplatform.net') navigator.serviceWorker.register('sw.js');
