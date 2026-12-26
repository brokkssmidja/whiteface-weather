'use strict';
const {describe, it} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const HOUR = 36e5;

function loadRose() {
  const store = {};
  const noop = () => {};
  const document = {
    getElementById: () => null,
    addEventListener: noop,
    querySelectorAll: () => [],
    querySelector: () => null,
  };
  const localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
  };
  const context = {
    document,
    localStorage,
    Date,
    Math,
    Map,
    Set,
    JSON,
    Number,
    String,
    isFinite,
    parseInt,
    parseFloat,
    console,
    setTimeout: () => 0,
    setInterval: () => 0,
    fetch: async () => { throw new Error('network disabled in unit test'); },
  };
  context.window = context;
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'rose.js'), 'utf8'), context);
  return context.window;
}

describe('wind rose 12 h and 24 h windows', () => {
  it('keeps only observations inside each lookback and leaves the 30 day default span keys', () => {
    const W = loadRose();
    const now = Date.parse('2026-12-26T16:00:00Z');
    const samples = [];
    for (let h = 0; h < 40 * 24; h++) {
      samples.push({t: now - h * HOUR, mph: 8, dir: h < 12 ? 270 : h < 24 ? 180 : 90});
    }
    const bins = W.WFRoseBinsFromSamples(samples, now);
    assert.equal(bins.d12.n, 13); // hours 0..12 inclusive at the cutoff edge
    assert.ok(bins.d24.n > bins.d12.n);
    assert.ok(bins.d7.n > bins.d24.n);
    assert.ok(bins.d30.n > bins.d7.n);
    assert.ok(bins.d12.n >= W.WFRoseMinSamples);
    const west = bins.d12.sectors[12].reduce((a, b) => a + b, 0);
    assert.ok(west >= 12, '12 h rose should be mostly west, got ' + west);
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    assert.match(html, /data-rose="12"/);
    assert.match(html, /data-rose="24"/);
    assert.match(html, /data-rose="30"[^>]*class="on"/);
  });

  it('treats fewer than 6 samples as not enough for a short rose', () => {
    const W = loadRose();
    const now = Date.now();
    const bins = W.WFRoseBinsFromSamples([
      {t: now - HOUR, mph: 6, dir: 10},
      {t: now - 2 * HOUR, mph: 7, dir: 20},
      {t: now - 3 * HOUR, mph: 5, dir: 30},
    ], now);
    assert.equal(bins.d12.n, 3);
    assert.ok(bins.d12.n < W.WFRoseMinSamples);
    assert.equal(W.WFRoseMinSamples, 6);
  });
});
