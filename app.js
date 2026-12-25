const API = 'https://open.er-api.com/v6/latest/USD';
const $ = s => document.querySelector(s);
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));

let codes = load('codes', ['USD', 'SZL', 'THB', 'GBP', 'EUR']);
let active = load('active', 'SZL');
let expr = load('expr', '1');
let data = load('rates', null);
let decimals = load('decimals', false);
let target = null; // row being changed; null = add a new row

const names = new Intl.DisplayNames(['en'], { type: 'currency' });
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

function render() {
  const rates = data?.rates;
  const amount = evaluate(expr);
  $('#rows').replaceChildren(...codes.map(c => {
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
      if (rates) expr = String(+(amount / rates[active] * rates[c]).toFixed(2));
      active = c; render();
    };
    row.append(cur, val);
    return row;
  }));
  save('codes', codes); save('active', active); save('expr', expr);
}

function status(failed) {
  const el = $('#status');
  if (!data) { el.textContent = failed ? 'No rates. Check connection' : 'Loading…'; el.className = 'old'; return; }
  const when = new Date(data.time * 1000).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  el.textContent = (failed ? 'Offline · rates of ' : 'Rates of ') + when;
  el.className = failed ? 'old' : '';
  $('#stamp').textContent = 'Last source update: ' + when;
}

async function refresh() {
  $('#status').textContent = 'Updating…';
  try {
    const r = await fetch(API, { cache: 'no-store' });
    const j = await r.json();
    if (j.result !== 'success') throw new Error('bad response');
    data = { rates: j.rates, time: j.time_last_update_unix };
    save('rates', data);
    status(false);
  } catch { status(true); }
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
  $('#list').replaceChildren(...all.map(c => {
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
    if (data) expr = String(+(amount / data.rates[from] * data.rates[active]).toFixed(2));
  }
  $('#settings').close(); render();
};
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());

status(false); render(); refresh();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
