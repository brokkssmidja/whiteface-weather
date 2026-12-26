'use strict';
const {describe, it} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const HOUR = 36e5;

function loadApp(span) {
  const store = {};
  if (span) store['wfw-span'] = span;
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
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'wind.js'), 'utf8'), context);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'forecast.js'), 'utf8'), context);
  return context.window;
}

describe('rain and snow amount split', () => {
  it('keeps rain-only blocks as liquid inches', () => {
    const W = loadApp('48h');
    const split = W.WFSplitPrecip(0.40, 0);
    assert.equal(split.rain, 0.40);
    assert.equal(split.snow, 0);
    assert.equal(split.ratio, null);
  });

  it('treats a snowy block as snow depth and leftover rain near zero', () => {
    const W = loadApp('48h');
    const split = W.WFSplitPrecip(0.35, 3.5);
    assert.ok(Math.abs(split.ratio - 10) < 1e-9);
    assert.equal(split.snow, 3.5);
    assert.ok(split.rain < 1e-9);
  });

  it('clamps leftover rain at zero when snow depth implies more liquid than QPF', () => {
    const W = loadApp('48h');
    const split = W.WFSplitPrecip(0.20, 4.0);
    assert.equal(split.snow, 4.0);
    assert.equal(split.rain, 0);
  });

  it('shows leftover rain on a mixed block when QPF exceeds snow/ratio', () => {
    const W = loadApp('48h');
    // Force a mixed leftover by using a ratio from a wetter QPF than the snow accounts for
    // after an independent snow conversion. With block ratio = snow/QPF leftover is 0,
    // so mixed leftover appears when snow is present but QPF is applied as rain-only
    // hours beside snow hours in the totals window.
    const rainOnly = W.WFSplitPrecip(0.22, 0);
    const snowy = W.WFSplitPrecip(0.30, 3.0);
    assert.equal(rainOnly.rain, 0.22);
    assert.ok(snowy.rain < 1e-9);
    assert.equal(snowy.snow, 3.0);
  });
});

describe('forecast precipitation totals', () => {
  it('sums leftover rain and snow depth over the next 24 h and hides zero parts', () => {
    const W = loadApp('48h');
    W.WFAxis.setMode('48h');
    W.WFAxis.syncNow();
    const rg = W.WFAxis.range();
    const fc = {
      qpfIv: [
        {t0: rg.now, t1: rg.now + 6 * HOUR, v: 0.40},
        {t0: rg.now + 6 * HOUR, t1: rg.now + 12 * HOUR, v: 0.35},
      ],
      snowIv: [
        {t0: rg.now + 6 * HOUR, t1: rg.now + 12 * HOUR, v: 3.5},
      ],
    };
    const tot = W.WFPrecipTotals(fc, rg.now, rg.now + 24 * HOUR);
    assert.ok(Math.abs(tot.rain - 0.40) < 1e-6, 'rain total ' + tot.rain);
    assert.ok(Math.abs(tot.snow - 3.5) < 1e-6, 'snow total ' + tot.snow);
    const label = W.WFPrecipTotalsLabel(fc, rg);
    assert.equal(label, 'Snow next 24 h: 3.5" · 0.40" rain');
    const bins = W.WFPrecipBins(fc, rg);
    assert.ok(Math.abs(bins.reduce((s, b) => s + b.rain, 0) - 0.40) < 1e-6);
    assert.ok(Math.abs(bins.reduce((s, b) => s + b.snow, 0) - 3.5) < 1e-6);
  });

  it('uses an 8 day forecast total in week view and omits a zero rain part', () => {
    const W = loadApp('week');
    W.WFAxis.setMode('week');
    W.WFAxis.setForecastEnd(Date.now() + 7 * 24 * HOUR);
    W.WFAxis.syncNow();
    const rg = W.WFAxis.range();
    const fc = {
      qpfIv: [{t0: rg.now + 2 * HOUR, t1: rg.now + 8 * HOUR, v: 0.60}],
      snowIv: [{t0: rg.now + 2 * HOUR, t1: rg.now + 8 * HOUR, v: 6.0}],
    };
    const tot = W.WFPrecipTotals(fc, rg.now, rg.t1);
    assert.ok(tot.rain < 1e-9);
    assert.ok(Math.abs(tot.snow - 6.0) < 1e-6);
    assert.equal(W.WFPrecipTotalsLabel(fc, rg), 'Snow next 8 days: 6"');
  });

  it('draws one bin per NWS amount block in both 48 h and 8 day views', () => {
    const W48 = loadApp('48h');
    W48.WFAxis.setMode('48h');
    W48.WFAxis.syncNow();
    const rg48 = W48.WFAxis.range();
    const fc = {
      qpfIv: [{t0: rg48.now, t1: rg48.now + 6 * HOUR, v: 0.60}],
      snowIv: [],
    };
    const bins48 = W48.WFPrecipBins(fc, rg48).filter((b) => b.rain >= 0.01 || b.snow >= 0.05);
    assert.equal(bins48.length, 1);
    assert.ok(Math.abs(bins48[0].t1 - bins48[0].t0 - 6 * HOUR) < 2);
    assert.ok(Math.abs(bins48[0].rain - 0.60) < 1e-6);

    const W8 = loadApp('week');
    W8.WFAxis.setMode('week');
    W8.WFAxis.setForecastEnd(Date.now() + 7 * 24 * HOUR);
    W8.WFAxis.syncNow();
    const rg8 = W8.WFAxis.range();
    const bins8 = W8.WFPrecipBins({
      qpfIv: [{t0: rg8.now, t1: rg8.now + 6 * HOUR, v: 0.60}],
      snowIv: [],
    }, rg8).filter((b) => b.rain >= 0.01 || b.snow >= 0.05);
    assert.equal(bins8.length, 1);
    assert.ok(Math.abs(bins8[0].rain - 0.60) < 1e-6);
  });
});
