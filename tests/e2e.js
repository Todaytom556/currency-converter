// Browser test of the app with both rate sources faked. Run: node tests/e2e.js
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..');
const types = { '.js': 'text/javascript', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png' };

(async () => {
  const server = http.createServer((q, r) => {
    const f = path.join(root, q.url === '/' ? 'index.html' : q.url);
    if (!fs.existsSync(f)) return r.writeHead(404).end();
    r.writeHead(200, { 'content-type': types[path.extname(f)] || 'text/plain' }); fs.createReadStream(f).pipe(r);
  }).listen(0);
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 412, height: 915 }, serviceWorkers: 'block' });
  const page = await context.newPage();
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  let live = { USD: '1', SZL: '20', THB: '40', GBP: '0.8', EUR: '0.9', BTC: '0.00001' };
  let daily = { USD: 1, SZL: 19, THB: 39, GBP: 0.7, EUR: 0.8, ZWL: 300 };
  let calls = 0;
  await page.route('https://api.coinbase.com/**', r => { calls++; return live ? r.fulfill({ json: { data: { rates: live } } }) : r.abort(); });
  await page.route('https://open.er-api.com/**', r => daily ? r.fulfill({ json: { result: 'success', time_last_update_unix: 1700000000, rates: daily } }) : r.abort());

  const shows = text => page.waitForSelector(`#status:has-text("${text}")`);
  const val = c => page.textContent(`.val[data-code=${c}]`);
  const tap = async keys => { for (const k of keys) await page.locator('#pad button', { hasText: k }).click(); };

  await page.goto(`http://localhost:${server.address().port}/`);
  await shows('Live');
  await tap('C50000');
  assert.strictEqual(await val('SZL'), '50,000');
  assert.strictEqual(await val('USD'), '2,500', 'live rate wins over daily');

  live = { ...live, SZL: '25' };
  const before = calls;
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForFunction(() => document.querySelector('.val[data-code=USD]').textContent === '2,000');
  assert(calls > before, 'returning to the app fetches again');

  await page.reload(); await shows('Live');
  assert.strictEqual(await val('SZL'), '50,000', 'amount is remembered');

  await page.locator('.cur', { hasText: 'EUR' }).click();
  await page.fill('#search', 'ZWL'); await page.locator('#list button').click();
  assert.strictEqual(await val('ZWL'), '600,000', 'daily source fills a missing code');
  await page.locator('.cur', { hasText: 'ZWL' }).click();
  await page.fill('#search', 'BTC');
  assert.strictEqual(await page.locator('#list button').count(), 0, 'non-currencies are hidden');
  await page.keyboard.press('Escape');

  live = null; await page.click('#refresh'); await shows('Daily rates');
  daily = null; await page.click('#refresh'); await shows('Offline');
  assert.notStrictEqual(await val('USD'), '—', 'saved rates still used offline');
  assert.deepStrictEqual(errors, []);
  console.log('e2e: all checks passed');
  await browser.close(); server.close();
})().catch(e => { console.error(e); process.exit(1); });
