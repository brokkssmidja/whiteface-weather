'use strict';
const {describe, it, afterEach} = require('node:test');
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
    Intl,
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

describe('mesonet snow depth units', () => {
  it('converts GeoJSON meters and timeseries scale_factor 0.01 meters to inches', () => {
    const W = loadApp('week');
    assert.ok(Math.abs(W.WFSnowMetersToInches(0.46) - 18.110236) < 1e-4);
    const raw = 46, scale = 0.01;
    assert.ok(Math.abs(W.WFSnowMetersToInches(raw * scale) - 18.110236) < 1e-4);
    assert.equal(W.WFSnowMetersToInches(null), null);
  });
});

describe('snow on ground header and chart', () => {
  afterEach(() => {});

  it('leads with depth, then new snow, and falls back when depth is missing', () => {
    const W = loadApp('week');
    W.WFAxis.setMode('week');
    W.WFAxis.setForecastEnd(Date.now() + 7 * 24 * HOUR);
    W.WFAxis.syncNow();
    const rg = W.WFAxis.range();
    const fc = {
      qpfIv: [],
      snowIv: [{t0: rg.now + 2 * HOUR, t1: rg.now + 8 * HOUR, v: 0.4}],
    };
    assert.equal(W.WFPrecipTotalsLabel(fc, rg), 'Snow next 8 days: 0.4"');
    W.WFSnowDepthNow = 18.110236;
    assert.equal(W.WFPrecipTotalsLabel(fc, rg), 'On the ground 18.1" · +0.4" new in 8 days');
    W.WFAxis.setMode('48h');
    const rg48 = W.WFAxis.range();
    assert.equal(W.WFPrecipTotalsLabel(fc, rg48), 'On the ground 18.1" · +0.4" new in 24 h');
  });

  it('starts the projected depth at the measured depth and adds forecast snow', () => {
    const W = loadApp('week');
    W.WFAxis.setMode('week');
    W.WFAxis.setForecastEnd(Date.now() + 7 * 24 * HOUR);
    W.WFAxis.syncNow();
    const rg = W.WFAxis.range();
    const fc = {
      snowIv: [{t0: rg.now + 2 * HOUR, t1: rg.now + 8 * HOUR, v: 0.4}],
    };
    const cum = W.WFSnowCumulative(fc, rg, 18.1);
    assert.equal(cum.pts[0].t, rg.now);
    assert.ok(Math.abs(cum.pts[0].v - 18.1) < 1e-9);
    assert.ok(Math.abs(cum.newSnow - 0.4) < 1e-6);
    assert.ok(Math.abs(cum.total - 18.5) < 1e-6);
  });

  it('draws measured depth, a snow-on-ground legend, and keeps new-snow bars', () => {
    const W = loadApp('week');
    W.WFAxis.setMode('week');
    W.WFAxis.setForecastEnd(Date.now() + 7 * 24 * HOUR);
    W.WFAxis.syncNow();
    const rg = W.WFAxis.range();
    W.WFSnowDepthNow = 18.1;
    W.WFSnowDepthObs = [
      {t: rg.now - 12 * HOUR, v: 17.6},
      {t: rg.now - 2 * HOUR, v: 18.0},
      {t: rg.now, v: 18.1},
    ];
    const html = W.WFPrecipStripHtml({
      snowIv: [{t0: rg.now + HOUR, t1: rg.now + 6 * HOUR, v: 0.4}],
      qpfIv: [],
    }, rg);
    assert.match(html, /On the ground 18\.1"<br>\+0\.4" new in 8 days/);
    assert.match(html, /Snow on ground/);
    assert.doesNotMatch(html, /running snow total/);
    assert.match(html, /class="snowmeas"/);
    assert.match(html, /class="snowcum"/);
    assert.match(html, /class="snowbar"/);
    assert.match(html, /class="snowcumlab"[^>]*>18\.5"/);
    assert.match(html, />20"</);
    assert.match(html, /Depth is measured at the Mesonet station, and new snow settles, so the projected depth is an upper estimate\./);
    const bar = html.match(/class="snowbar"[^>]*height="([\d.]+)"/);
    assert.ok(bar && +bar[1] >= 10, 'new snow bar height ' + (bar && bar[1]));
  });
});

describe('snow depth slider readout', () => {
  it('shows new snow plus projected depth on forecast hours and measured depth on past hours', () => {
    const W = loadApp('week');
    W.WFSnowDepthNow = 18.1;
    const forecast = W.WFTempReadoutHtml({
      t: Date.UTC(2026, 11, 30, 18),
      kind: 'forecast',
      tf: 24,
      pop: 40,
      sky: 90,
      rain: 0,
      snow: 0.1,
      snowSoFar: 0.1,
      ice: 0,
      shortForecast: 'Snow',
    });
    assert.match(forecast, /0\.1" new this hour · ~18\.2" on ground/);
    const past = W.WFTempReadoutHtml({
      t: Date.UTC(2026, 11, 30, 12),
      kind: 'measured',
      tf: 23.2,
      snowDepth: 18.1,
    });
    assert.match(past, /measured/);
    assert.match(past, /18\.1" on ground/);
  });
});

describe('storm banner stays on new snow', () => {
  it('still keys the banner off forecast snowfall, not snow on the ground', () => {
    const W = loadApp('week');
    W.WFSnowDepthNow = 18.1;
    const now = Date.parse('2026-12-26T12:00:00-05:00');
    assert.equal(W.WFSnowBanner({snowIv: [{t0: now, t1: now + 6 * HOUR, v: 1.4}]}, now), null);
    const model = W.WFSnowBanner({
      daily: [],
      snowIv: [{t0: now, t1: now + 12 * HOUR, v: 6.0}],
    }, now);
    assert.ok(model);
    assert.ok(Math.abs(model.tot - 6) < 1e-6);
  });
});
