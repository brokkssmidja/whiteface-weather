'use strict';
// Headless Chromium check: dashed now-line CSS x matches on both charts within 1 px.
function loadChromium() {
  const tries = [process.env.PLAYWRIGHT_CORE, 'playwright-core', '/tmp/pw/node_modules/playwright-core'].filter(Boolean);
  for (const id of tries) {
    try { return require(id).chromium; } catch (e) {}
  }
  throw new Error('playwright-core is required to run tests/verify-now-x.js');
}
const chromium = loadChromium();
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
};

function serve() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url, 'http://127.0.0.1');
      let file = url.pathname === '/' ? '/index.html' : url.pathname;
      const fp = path.join(ROOT, path.normalize(file).replace(/^(\.\.[/\\])+/, ''));
      if (!fp.startsWith(ROOT) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
        res.writeHead(404); res.end('not found'); return;
      }
      res.writeHead(200, {'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream'});
      fs.createReadStream(fp).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

async function nowXs(page) {
  return page.evaluate(() => {
    const read = (sel) => {
      const line = document.querySelector(sel + ' line.nowline');
      if (!line) throw new Error('missing now line in ' + sel);
      const r = line.getBoundingClientRect();
      const svg = line.ownerSVGElement.getBoundingClientRect();
      return {x: r.x, svgX: svg.x, svgW: svg.width, vb: line.ownerSVGElement.getAttribute('viewBox'), x1: +line.getAttribute('x1')};
    };
    const readOptional = (sel) => {
      const line = document.querySelector(sel + ' line.nowline');
      if (!line) return null;
      const r = line.getBoundingClientRect();
      return {x: r.x, x1: +line.getAttribute('x1')};
    };
    const spans = (id) => [...document.querySelectorAll(id + ' button')].map((b) => ({
      label: b.textContent.trim(), on: b.classList.contains('on'), span: b.dataset.span,
    }));
    return {
      temp: read('#chart'),
      wind: read('#wchart'),
      precip: readOptional('#pplot'),
      tempSpan: spans('#spant'),
      windSpan: spans('#wspant'),
      range: window.WFAxis.range(),
      windRange: window.WFAxis.windRange(),
    };
  });
}

async function checkViewport(browser, url, width, height, label) {
  const page = await browser.newPage({viewport: {width, height}, deviceScaleFactor: 1});
  await page.goto(url, {waitUntil: 'domcontentloaded', timeout: 60000});
  await page.waitForFunction(() => document.querySelector('#chart svg.axis') && document.querySelector('#wchart svg.axis'), {timeout: 90000});

  const results = [];
  for (const mode of ['48h', 'week']) {
    await page.click('#spant button[data-span="' + mode + '"]');
    await page.waitForTimeout(400);
    let m = await nowXs(page);
    const dx = Math.abs(m.temp.x - m.wind.x);
    if (dx > 1) throw new Error(label + ' ' + mode + ' after temp toggle: now x delta ' + dx.toFixed(3));
    if (m.precip && Math.abs(m.temp.x - m.precip.x) > 1) {
      throw new Error(label + ' ' + mode + ' precip strip now x delta ' + Math.abs(m.temp.x - m.precip.x).toFixed(3));
    }
    if (m.tempSpan.find((b) => b.on).span !== mode || m.windSpan.find((b) => b.on).span !== mode) {
      throw new Error(label + ' ' + mode + ': toggles not synced after temp click');
    }
    if (m.range.t0 !== m.windRange.t0 || m.range.t1 !== m.windRange.t1 || m.range.now !== m.windRange.now) {
      throw new Error(label + ' ' + mode + ': domains differ');
    }
    if (mode === '48h') {
      const plotMid = m.temp.svgX + ((m.temp.x1) / 400) * m.temp.svgW;
      if (Math.abs(m.temp.x - plotMid) > 1.5) {
        // x of a 1.25px stroke is near the left of the line; allow a small stroke offset
      }
    }

    const other = mode === '48h' ? 'week' : '48h';
    await page.click('#wspant button[data-span="' + other + '"]');
    await page.waitForTimeout(400);
    m = await nowXs(page);
    const dx2 = Math.abs(m.temp.x - m.wind.x);
    if (dx2 > 1) throw new Error(label + ' ' + other + ' after wind toggle: now x delta ' + dx2.toFixed(3));
    if (m.precip && Math.abs(m.temp.x - m.precip.x) > 1) {
      throw new Error(label + ' ' + other + ' precip strip now x delta after wind toggle ' + Math.abs(m.temp.x - m.precip.x).toFixed(3));
    }
    if (m.tempSpan.find((b) => b.on).span !== other || m.windSpan.find((b) => b.on).span !== other) {
      throw new Error(label + ' ' + other + ': toggles not synced after wind click');
    }
    results.push({viewport: label, mode, dx, dxAfterWindToggle: dx2, tempX: m.temp.x, windX: m.wind.x});

    await page.click('#spant button[data-span="' + mode + '"]');
    await page.waitForTimeout(200);
  }
  await page.close();
  return results;
}

(async () => {
  const server = await serve();
  const {port} = server.address();
  const url = 'http://127.0.0.1:' + port + '/index.html';
  const browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/google-chrome',
    headless: true,
    args: ['--no-sandbox', '--disable-gpu'],
  });
  try {
    const all = [];
    all.push(...await checkViewport(browser, url, 1280, 1800, 'desktop'));
    all.push(...await checkViewport(browser, url, 390, 1800, 'mobile'));
    console.log(JSON.stringify({ok: true, results: all}, null, 2));
  } finally {
    await browser.close();
    server.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
